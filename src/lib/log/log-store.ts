// The Log's on-device store and sync client (stage 3 of the offline-first
// decision in docs/adr/0006): every capture applies to local state
// immediately, stamped with the tap time, and is queued as a log-router
// mutation. The queue replays FIFO whenever we're online - the router's
// writes are idempotent upserts with last-write-wins on `updatedAt`, so a
// replay after a signal drop can never duplicate or distort a capture. Once
// the queue is dry, a pull of `listByClient` re-converges local state with
// whatever other devices have done.
//
// Local guards deliberately mirror the router's rules (one Open Session,
// end-after-start, pivot-after-start) so a capture that would be rejected at
// sync time is rejected at tap time instead, while there's still a thumb on
// the screen to fix it.
import {
	END_AFTER_START_MESSAGE,
	OPEN_SESSION_EDIT_MESSAGE
} from "@/schema/log-schema";
import type { AppRouter } from "@/server/api/app-router";
import type { LogRouterOutput } from "@/server/api/routers/log-router";
import { TRPCClientError, createTRPCClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { loadPersistedLog, savePersistedLog } from "./log-db";
import {
	dayKeyIn,
	deviceTimeZone,
	endsSameDayAfterStart,
	instantOf,
	nowStamp,
	todayKeyIn
} from "./log-time";
import {
	EMPTY_LOG_STATE,
	upgradeSession,
	withLocalTimes,
	type HandoverType,
	type LogOp,
	type LogSession,
	type LogState,
	type LogTransportItemType,
	type QueuedLogOp
} from "./log-types";

let state: LogState = EMPTY_LOG_STATE;
const listeners = new Set<() => void>();

export function getLogState(): LogState {
	return state;
}

export function subscribeLog(listener: () => void): () => void {
	listeners.add(listener);
	start();
	return () => listeners.delete(listener);
}

function setState(patch: Partial<LogState>) {
	state = { ...state, ...patch };
	for (const listener of listeners) listener();
}

/** setState + persist - for changes that must survive the tab closing. */
function commit(patch: Partial<LogState>) {
	setState(patch);
	// An auto-end nudge only outlives its Session while the Session exists -
	// promoting or deleting it takes the nudge with it.
	const autoEnded = state.autoEnded.filter((id) =>
		state.sessions.some((session) => session.id === id)
	);
	if (autoEnded.length !== state.autoEnded.length) setState({ autoEnded });
	void savePersistedLog({
		sessions: state.sessions,
		clients: state.clients,
		queue: state.queue,
		autoEnded: state.autoEnded
	});
}

// A client-generated id so an offline create has stable identity and its
// replay is an idempotent upsert. The column is a plain string, so this is a
// UUID rather than the cuid Prisma mints server-side - same guarantee, no
// extra dependency to generate one on-device.
const newId = () => crypto.randomUUID();

/**
 * Participants are deduped and ordered by id, the same order the server reads
 * them back in. Promotion treats the first as the Session's primary
 * participant, so both sides have to agree on who that is.
 */
const participantIds = (clientIds: string[]) =>
	[...new Set(clientIds)].sort((a, b) => a.localeCompare(b));

const sortSessions = (sessions: LogSession[]) =>
	[...sessions].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));

const isAfter = (a: string, b: string) => Date.parse(a) > Date.parse(b);

const openSessionOf = (sessions: LogSession[]) =>
	sessions.find((session) => session.endTime === null) ?? null;

function mustFind(id: string): LogSession {
	const session = state.sessions.find((s) => s.id === id);
	if (!session) throw new Error("That Session no longer exists");
	return session;
}

function enqueue(sessions: LogSession[], op: LogOp) {
	commit({ sessions: sortSessions(sessions), queue: [...state.queue, op] });
	void syncLog();
}

// --- capture actions -------------------------------------------------------

export interface StartResult {
	session: LogSession;
	/**
	 * The Session this Start hands over from - the Open one it auto-closed, or
	 * the latest already-closed Session earlier the same day. Both stamped
	 * times are known now, so this is the moment to prompt for the drive.
	 */
	previous: LogSession | null;
}

export function startSession(input: {
	clientIds: string[];
	startAt: Date;
}): StartResult {
	const timeZone = deviceTimeZone();
	const startAt = input.startAt.toISOString();
	const clientIds = participantIds(input.clientIds);
	if (clientIds.length === 0) throw new Error("Pick at least one Client");

	const open = openSessionOf(state.sessions);
	if (open && dayKeyIn(startAt, open.timeZone) !== open.date) {
		throw new Error(
			"You still have an Open Session from another day - end it with the right time first"
		);
	}
	if (open && isAfter(open.startAt, startAt)) {
		throw new Error(
			"An Open Session can't be closed at this start time - end it with the right time first"
		);
	}

	const stamp = nowStamp();
	const session = withLocalTimes({
		id: newId(),
		startAt,
		endAt: null,
		timeZone,
		clientIds,
		precededById: null,
		handoverType: null,
		interClientDistance: null,
		interClientDuration: null,
		transportItems: [],
		updatedAt: stamp
	});

	const previous =
		open ??
		sortSessions(
			state.sessions.filter(
				(s) =>
					s.date === session.date &&
					s.endAt !== null &&
					!isAfter(s.endAt, startAt)
			)
		).at(-1) ??
		null;

	// At most one Open Session: starting the next Client auto-closes the
	// previous at the moment the new one begins - exactly what the router's
	// `start` does when it syncs.
	const sessions = [
		...state.sessions.map((s) =>
			s.id === open?.id
				? withLocalTimes({ ...s, endAt: startAt, updatedAt: stamp })
				: s
		),
		session
	];

	enqueue(sessions, {
		kind: "start",
		input: { id: session.id, startAt, timeZone, clientIds, updatedAt: stamp }
	});

	return { session, previous };
}

const END_OF_DAY = "23:59";

/**
 * Sessions can't cross midnight and overnights aren't supported: a Session
 * still Open after its day ended - in its own timezone - closes
 * automatically at end-of-day there, so the day becomes promotable and the
 * next morning starts clean. The end time is editable afterwards like any
 * other capture. Runs wherever the store wakes up (hydration, reconnect, the
 * heartbeat, a pull that delivers a stale Open Session from another device) -
 * with or without signal.
 */
function closeOverdueSessions() {
	const open = openSessionOf(state.sessions);
	if (!open || open.date >= todayKeyIn(open.timeZone)) return;
	const endAt = instantOf(open.date, END_OF_DAY, open.timeZone);
	// A Session started in the day's final minute can't fit an end after its
	// start - the console offers an edit escape hatch for that one.
	if (!isAfter(endAt.toISOString(), open.startAt)) return;
	endSession(open.id, endAt);
	// 23:59 is the day-boundary rule, not when the Provider actually stopped -
	// nudge until the end time is confirmed or fixed.
	commit({ autoEnded: [...new Set([...state.autoEnded, open.id])] });
}

/** The Provider confirmed (or fixed) an auto-ended Session's end time. */
export function dismissAutoEnded(id: string) {
	commit({ autoEnded: state.autoEnded.filter((ended) => ended !== id) });
}

export function endSession(id: string, at: Date) {
	const session = mustFind(id);
	const endAt = at.toISOString();
	if (!endsSameDayAfterStart(session.startAt, endAt, session.timeZone)) {
		throw new Error(END_AFTER_START_MESSAGE);
	}

	const stamp = nowStamp();
	enqueue(
		state.sessions.map((s) =>
			s.id === id ? withLocalTimes({ ...s, endAt, updatedAt: stamp }) : s
		),
		{ kind: "end", input: { id, endAt, updatedAt: stamp } }
	);
}

/**
 * Correct or backfill a Session with typed wall-clock times, read in the
 * Session's own timezone (the device's, for a backfill).
 */
export function editSession(input: {
	id: string | null;
	date: string;
	startTime: string;
	endTime: string | null;
	clientIds: string[];
	transportItems?: LogSession["transportItems"];
}) {
	const clientIds = participantIds(input.clientIds);
	if (clientIds.length === 0) throw new Error("Pick at least one Client");

	const existing = input.id
		? state.sessions.find((s) => s.id === input.id)
		: undefined;
	const timeZone = existing?.timeZone ?? deviceTimeZone();
	// A time left as it was keeps the instant stamped at the tap, seconds and
	// all, so a Handover's end-to-start link still lines up.
	const unchanged = existing?.date === input.date ? existing : undefined;
	const startAt =
		unchanged?.startTime === input.startTime
			? unchanged.startAt
			: instantOf(input.date, input.startTime, timeZone).toISOString();
	const endAt =
		input.endTime === null
			? null
			: unchanged?.endTime === input.endTime && unchanged.endAt !== null
				? unchanged.endAt
				: instantOf(input.date, input.endTime, timeZone).toISOString();
	if (endAt !== null && !endsSameDayAfterStart(startAt, endAt, timeZone)) {
		throw new Error(END_AFTER_START_MESSAGE);
	}

	// At most one Open Session: an edit that leaves this Session Open (or
	// backfills a new Open one) must not create a second - the same guard the
	// router applies on replay.
	if (endAt === null) {
		const open = openSessionOf(state.sessions);
		if (open && open.id !== input.id) {
			throw new Error(OPEN_SESSION_EDIT_MESSAGE);
		}
	}

	const stamp = nowStamp();
	const session = withLocalTimes({
		id: existing?.id ?? newId(),
		startAt,
		endAt,
		timeZone,
		clientIds,
		precededById: existing?.precededById ?? null,
		handoverType: existing?.handoverType ?? null,
		interClientDistance: existing?.interClientDistance ?? null,
		interClientDuration: existing?.interClientDuration ?? null,
		transportItems: input.transportItems ?? existing?.transportItems ?? [],
		updatedAt: stamp
	});

	enqueue([...state.sessions.filter((s) => s.id !== session.id), session], {
		kind: "edit",
		input: {
			id: session.id,
			startAt,
			endAt,
			timeZone,
			clientIds,
			transportItems: input.transportItems?.map((item) => ({
				id: item.id,
				type: item.type,
				amount: item.amount,
				note: item.note ?? undefined
			})),
			updatedAt: stamp
		}
	});

	// Saving an edit is exactly the review the auto-end nudge asks for.
	if (state.autoEnded.includes(session.id)) dismissAutoEnded(session.id);
}

export function deleteSession(id: string) {
	enqueue(
		state.sessions
			.filter((s) => s.id !== id)
			.map((s) =>
				s.precededById === id
					? { ...s, precededById: null, handoverType: null }
					: s
			),
		{ kind: "delete", input: { id } }
	);
}

export function recordTrip(input: {
	workSessionId: string;
	distance: number;
	note?: string;
}) {
	if (!(input.distance > 0)) throw new Error("Distance must be positive");
	pushTransportItem(input.workSessionId, {
		kind: "recordTrip",
		input: { ...input, id: newId() }
	});
}

export function recordCost(input: {
	workSessionId: string;
	type: Exclude<LogTransportItemType, "DISTANCE">;
	amount: number;
	note?: string;
}) {
	if (!(input.amount >= 0)) throw new Error("Cost can't be negative");
	pushTransportItem(input.workSessionId, {
		kind: "recordCost",
		input: { ...input, id: newId() }
	});
}

function pushTransportItem(
	workSessionId: string,
	op: Extract<LogOp, { kind: "recordTrip" | "recordCost" }>
) {
	const session = mustFind(workSessionId);
	const item = {
		id: op.input.id,
		type: op.kind === "recordTrip" ? ("DISTANCE" as const) : op.input.type,
		amount: op.kind === "recordTrip" ? op.input.distance : op.input.amount,
		note: op.input.note ?? null
	};
	enqueue(
		state.sessions.map((s) =>
			s.id === session.id
				? { ...s, transportItems: [...s.transportItems, item] }
				: s
		),
		op
	);
}

// A composition change is an In-Place Handover: close the current Session at
// the pivot instant and open a new one at the same instant with the changed
// Client list - the same split the router's splitAtPivot performs on replay.
export function changeParticipants(input: {
	workSessionId: string;
	clientId: string;
	at: Date;
	change: "add" | "remove";
}): LogSession {
	const session = mustFind(input.workSessionId);
	if (session.endTime !== null) {
		throw new Error(
			"Participants can only change on an Open Session - edit the captured Sessions instead"
		);
	}
	const pivotAt = input.at.toISOString();
	if (!endsSameDayAfterStart(session.startAt, pivotAt, session.timeZone)) {
		throw new Error("The change must happen after the Session started");
	}

	let clientIds: string[];
	if (input.change === "add") {
		if (session.clientIds.includes(input.clientId)) {
			throw new Error("That Client is already in this Session");
		}
		clientIds = participantIds([...session.clientIds, input.clientId]);
	} else {
		clientIds = session.clientIds.filter((id) => id !== input.clientId);
		if (clientIds.length === session.clientIds.length) {
			throw new Error("That Client is not in this Session");
		}
		if (clientIds.length === 0) {
			throw new Error(
				"A Session needs at least one Client - delete it instead"
			);
		}
	}

	const stamp = nowStamp();
	const opened = withLocalTimes({
		id: newId(),
		startAt: pivotAt,
		endAt: null,
		timeZone: session.timeZone,
		clientIds,
		precededById: session.id,
		handoverType: "IN_PLACE",
		interClientDistance: null,
		interClientDuration: null,
		transportItems: [],
		updatedAt: stamp
	});

	enqueue(
		[
			...state.sessions.map((s) =>
				s.id === session.id
					? withLocalTimes({ ...s, endAt: pivotAt, updatedAt: stamp })
					: s
			),
			opened
		],
		{
			kind: input.change === "add" ? "addParticipant" : "removeParticipant",
			input: {
				workSessionId: session.id,
				clientId: input.clientId,
				pivotAt,
				newWorkSessionId: opened.id,
				updatedAt: stamp
			}
		}
	);

	return opened;
}

export function captureHandover(input: {
	workSessionId: string;
	precededByWorkSessionId: string;
	handoverType: HandoverType;
	interClientDistance?: number;
	interClientDuration?: number;
}) {
	mustFind(input.workSessionId);
	const isTravel = input.handoverType === "TRAVEL";
	if (
		isTravel &&
		!(input.interClientDistance && input.interClientDistance > 0)
	) {
		throw new Error("Distance is required for a travel Handover");
	}

	const stamp = nowStamp();
	enqueue(
		state.sessions.map((s) =>
			s.id === input.workSessionId
				? {
						...s,
						precededById: input.precededByWorkSessionId,
						handoverType: input.handoverType,
						interClientDistance: isTravel
							? (input.interClientDistance ?? null)
							: null,
						interClientDuration: isTravel
							? (input.interClientDuration ?? null)
							: null,
						updatedAt: stamp
					}
				: s
		),
		{ kind: "captureHandover", input: { ...input, updatedAt: stamp } }
	);
}

/**
 * Promotion consumed a day server-side (via the online-only promoteDay
 * mutation) - drop its Sessions locally without queueing anything.
 */
export function dropDay(dateKey: string) {
	commit({
		sessions: state.sessions.filter((s) => s.date !== dateKey)
	});
	void syncLog();
}

// --- sync ------------------------------------------------------------------

type Api = ReturnType<typeof createApi>;
const createApi = () =>
	createTRPCClient<AppRouter>({
		links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })]
	});
let apiInstance: Api | null = null;
const api = () => (apiInstance ??= createApi());

const instant = (iso: string) => new Date(iso);

// Ops queued before Sessions carried instants replay in their wall-clock
// shape, which the router still accepts.
function send(op: QueuedLogOp) {
	const log = api().log;
	switch (op.kind) {
		case "start": {
			const { updatedAt, ...rest } = op.input;
			return log.start.mutate(
				"startAt" in rest
					? {
							...rest,
							startAt: instant(rest.startAt),
							updatedAt: instant(updatedAt)
						}
					: { ...rest, date: instant(rest.date), updatedAt: instant(updatedAt) }
			);
		}
		case "end": {
			const { updatedAt, ...rest } = op.input;
			return log.end.mutate(
				"endAt" in rest
					? {
							...rest,
							endAt: instant(rest.endAt),
							updatedAt: instant(updatedAt)
						}
					: { ...rest, updatedAt: instant(updatedAt) }
			);
		}
		case "edit": {
			const { updatedAt, ...rest } = op.input;
			return log.edit.mutate(
				"startAt" in rest
					? {
							...rest,
							startAt: instant(rest.startAt),
							endAt: rest.endAt === null ? null : instant(rest.endAt),
							updatedAt: instant(updatedAt)
						}
					: { ...rest, date: instant(rest.date), updatedAt: instant(updatedAt) }
			);
		}
		case "delete":
			return log.delete.mutate(op.input);
		case "addParticipant":
		case "removeParticipant": {
			const { updatedAt, ...rest } = op.input;
			const input =
				"pivotAt" in rest
					? {
							...rest,
							pivotAt: instant(rest.pivotAt),
							updatedAt: instant(updatedAt)
						}
					: { ...rest, updatedAt: instant(updatedAt) };
			return op.kind === "addParticipant"
				? log.addParticipant.mutate(input)
				: log.removeParticipant.mutate(input);
		}
		case "recordTrip":
			return log.recordTrip.mutate(op.input);
		case "recordCost":
			return log.recordCost.mutate(op.input);
		case "captureHandover": {
			const { updatedAt, ...rest } = op.input;
			return log.captureHandover.mutate({
				...rest,
				updatedAt: instant(updatedAt)
			});
		}
	}
}

/**
 * A response the server actively rejected (validation, conflict, not-found).
 * Anything else - fetch failure, timeout, aborted navigation - is transient
 * network trouble: keep the op queued and retry on the next trigger.
 */
const isServerRejection = (
	error: unknown
): error is TRPCClientError<AppRouter> =>
	error instanceof TRPCClientError && error.data != null;

let syncPromise: Promise<void> | null = null;

/** Drain the queue, then pull. Coalesces concurrent triggers into one run. */
export function syncLog(): Promise<void> {
	if (typeof window === "undefined") return Promise.resolve();
	syncPromise ??= drainAndPull().finally(() => {
		syncPromise = null;
	});
	return syncPromise;
}

async function drainAndPull() {
	if (!navigator.onLine) {
		setState({ online: false });
		return;
	}
	setState({ online: true, syncing: true });
	try {
		// Loop until local and server state converge: taps can land while a
		// pull is in flight, and the pull itself can enqueue work (auto-closing
		// a stale Open Session another device left behind) - both drain in the
		// next round rather than waiting for the heartbeat. Each round only
		// recurs when the queue grew, so this can't spin.
		for (;;) {
			while (state.queue.length > 0) {
				const op = state.queue[0];
				try {
					await send(op);
				} catch (error) {
					if (!isServerRejection(error)) return; // offline again - retry later
					// The server refused this capture; dropping it and re-pulling
					// converges local state, and the message tells the Provider why.
					commit({ queue: state.queue.slice(1), lastSyncError: error.message });
					continue;
				}
				commit({ queue: state.queue.slice(1) });
			}

			const rows = await api().log.listByClient.query();
			// New taps landed while the pull was in flight - drain them before
			// reconciling rather than clobbering them with a pre-tap snapshot.
			if (state.queue.length > 0) continue;
			commit(fromServer(rows));
			closeOverdueSessions();
			if (state.queue.length === 0) return;
		}
	} catch {
		// Transient network failure mid-sync; the queue is intact.
	} finally {
		setState({ syncing: false });
	}
}

export function clearSyncError() {
	setState({ lastSyncError: null });
}

function fromServer(rows: LogRouterOutput["listByClient"]): {
	sessions: LogSession[];
	clients: LogState["clients"];
} {
	// A group Session appears under each participant's section - dedupe by id.
	const byId = new Map<string, LogSession>();
	for (const row of rows) {
		for (const session of row.sessions) {
			byId.set(
				session.id,
				withLocalTimes({
					id: session.id,
					startAt: session.startAt.toISOString(),
					endAt: session.endAt ? session.endAt.toISOString() : null,
					timeZone: session.timeZone,
					clientIds: session.participants.map((p) => p.clientId),
					precededById: session.precededByWorkSessionId,
					handoverType: session.handoverType,
					interClientDistance:
						session.interClientDistance === null
							? null
							: Number(session.interClientDistance),
					interClientDuration:
						session.interClientDuration === null
							? null
							: Number(session.interClientDuration),
					transportItems: session.transportItems.map((item) => ({
						id: item.id,
						type: item.type,
						amount: Number(item.amount),
						note: item.note
					})),
					updatedAt: session.updatedAt.toISOString()
				})
			);
		}
	}
	return {
		sessions: sortSessions([...byId.values()]),
		clients: rows.map((row) => row.client)
	};
}

// --- lifecycle -------------------------------------------------------------

let started = false;

function start() {
	if (started || typeof window === "undefined") return;
	started = true;

	setState({ online: navigator.onLine });

	void loadPersistedLog().then((persisted) => {
		// Captures made in the instant before hydration completed win over the
		// persisted snapshot; the pull below re-converges everything anyway.
		if (persisted && state.queue.length === 0 && state.sessions.length === 0) {
			// `autoEnded` postdates the first persisted records - default it in -
			// and Sessions persisted before they carried instants upgrade here.
			setState({
				autoEnded: [],
				...persisted,
				sessions: sortSessions(persisted.sessions.map(upgradeSession)),
				hydrated: true
			});
		} else {
			setState({ hydrated: true });
		}
		closeOverdueSessions();
		void syncLog();
	});

	window.addEventListener("online", () => {
		setState({ online: true });
		closeOverdueSessions();
		void syncLog();
	});
	window.addEventListener("offline", () => setState({ online: false }));
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") {
			closeOverdueSessions();
			void syncLog();
		}
	});
	// Captures sync on the spot; this heartbeat catches missed edges (a
	// flapping connection, another device promoting the day) and the midnight
	// rollover of a Session left running on-screen.
	setInterval(() => {
		closeOverdueSessions();
		void syncLog();
	}, 60_000);
}
