import { client } from "@/lib/orpc";
import { createLogStore, type LogServer } from "@melvin/domain/log/log-store";
import type { QueuedLogOp } from "@melvin/domain/log/log-types";
import { ORPCError } from "@orpc/client";
import { indexedDbLogStorage } from "./log-db";

const instant = (iso: string) => new Date(iso);

// Ops queued before Sessions carried instants replay in their wall-clock
// shape, which the API still accepts.
function send(op: QueuedLogOp) {
	const { log } = client;
	switch (op.kind) {
		case "start": {
			const { updatedAt, ...rest } = op.input;
			return log.start(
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
			return log.end(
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
			return log.edit(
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
			return log.delete(op.input);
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
				? log.addParticipant(input)
				: log.removeParticipant(input);
		}
		case "recordTrip":
			return log.recordTrip(op.input);
		case "recordCost":
			return log.recordCost(op.input);
		case "captureHandover": {
			const { updatedAt, ...rest } = op.input;
			return log.captureHandover({
				...rest,
				updatedAt: instant(updatedAt)
			});
		}
	}
}

async function pull() {
	const rows = await client.log.listByClient();
	return {
		sessions: rows.flatMap((row) =>
			row.sessions.map((session) => ({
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
			}))
		),
		clients: rows.map((row) => row.client)
	};
}

const apiLogServer: LogServer = {
	send,
	pull,
	rejectionMessage: (error) =>
		error instanceof ORPCError && error.status < 500 ? error.message : null
};

const store = createLogStore({
	storage: indexedDbLogStorage,
	server: apiLogServer,
	isOnline: () => navigator.onLine,
	// The column is a plain string, so this is a UUID rather than the cuid
	// Prisma mints server-side - same guarantee, no extra dependency.
	newId: () => crypto.randomUUID()
});

let started = false;

function start() {
	if (started || typeof window === "undefined") return;
	started = true;

	store.setOnline(navigator.onLine);
	void store.hydrate();

	window.addEventListener("online", () => {
		store.setOnline(true);
		store.wake();
	});
	window.addEventListener("offline", () => store.setOnline(false));
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") store.wake();
	});
	// Captures sync on the spot; this heartbeat catches missed edges (a
	// flapping connection, another device promoting the day) and the midnight
	// rollover of a Session left running on-screen.
	setInterval(store.wake, 60_000);
}

export const getLogState = store.getState;

export function subscribeLog(listener: () => void): () => void {
	const unsubscribe = store.subscribe(listener);
	start();
	return unsubscribe;
}

export const {
	startSession,
	endSession,
	editSession,
	deleteSession,
	recordTrip,
	recordCost,
	changeParticipants,
	captureHandover,
	dismissAutoEnded,
	dropDay,
	clearSyncError
} = store;
