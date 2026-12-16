// The Log's on-device model. Everything here is JSON-serializable (instants
// and stamps as ISO strings, day keys as "yyyy-MM-dd", times as "HH:mm") so
// the whole state round-trips through IndexedDB and the queued mutations
// replay verbatim against the log-router after an offline period.
import { LEGACY_TIME_ZONE, dayKeyIn, instantOf, timeIn } from "./log-time";

export type LogTransportItemType = "DISTANCE" | "PARKING" | "TOLL" | "OTHER";

export interface LogTransportItem {
	id: string;
	type: LogTransportItemType;
	amount: number;
	note: string | null;
}

export type HandoverType = "TRAVEL" | "IN_PLACE";

export interface LogSession {
	id: string;
	/** ISO instants stamped on the device; an Open Session has no endAt. */
	startAt: string;
	endAt: string | null;
	/** IANA timezone of the device at the Session's start. */
	timeZone: string;
	/** The Session's day, "yyyy-MM-dd", in its own timezone. */
	date: string;
	/** "HH:mm" wall-clock times in the Session's own timezone. */
	startTime: string;
	endTime: string | null;
	clientIds: string[];
	precededById: string | null;
	handoverType: HandoverType | null;
	interClientDistance: number | null;
	interClientDuration: number | null;
	transportItems: LogTransportItem[];
	/** ISO stamp of the tap that last changed this Session (last-write-wins). */
	updatedAt: string;
}

type LocalTimes = "date" | "startTime" | "endTime";

/** A Session's stored fields - everything but its derived local times. */
export type StoredLogSession = Omit<LogSession, LocalTimes>;

/** Derives the Session's day and wall-clock times from its own timezone. */
export function withLocalTimes(session: StoredLogSession): LogSession {
	const { startAt, endAt, timeZone } = session;
	return {
		...session,
		date: dayKeyIn(startAt, timeZone),
		startTime: timeIn(startAt, timeZone),
		endTime: endAt === null ? null : timeIn(endAt, timeZone)
	};
}

/** A Session persisted before Sessions carried instants and a timezone. */
export type LegacyLogSession = Omit<
	LogSession,
	"startAt" | "endAt" | "timeZone"
>;

/** Persisted Sessions of either shape, as the current shape. */
export function upgradeSession(
	session: LogSession | LegacyLogSession
): LogSession {
	if ("startAt" in session) return withLocalTimes(session);
	const timeZone = LEGACY_TIME_ZONE;
	return withLocalTimes({
		...session,
		startAt: instantOf(session.date, session.startTime, timeZone).toISOString(),
		endAt:
			session.endTime === null
				? null
				: instantOf(session.date, session.endTime, timeZone).toISOString(),
		timeZone
	});
}

export interface LogClient {
	id: string;
	name: string;
}

/** The Session's logged trips (DISTANCE items, in km). */
export const tripsOf = (session: LogSession) =>
	session.transportItems.filter((item) => item.type === "DISTANCE");

/** The Session's flat travel costs (parking, tolls, other; in dollars). */
export const costsOf = (session: LogSession) =>
	session.transportItems.filter((item) => item.type !== "DISTANCE");

export const sumAmounts = (items: LogTransportItem[]) =>
	items.reduce((sum, item) => sum + item.amount, 0);

/** More than one participant - mirrors the server's groupSize derivation. */
export const isGroupSession = (session: Pick<LogSession, "clientIds">) =>
	session.clientIds.length > 1;

// One queued log-router mutation. Inputs mirror the router contract; ids are
// minted on-device so replays are idempotent upserts, and `updatedAt` carries
// the tap time so a delayed upload never distorts the recorded day.
export type LogOp =
	| {
			kind: "start";
			input: {
				id: string;
				startAt: string;
				timeZone: string;
				clientIds: string[];
				updatedAt: string;
			};
	  }
	| {
			kind: "end";
			input: { id: string; endAt: string; updatedAt: string };
	  }
	| {
			kind: "edit";
			input: {
				id: string;
				startAt: string;
				endAt: string | null;
				timeZone: string;
				clientIds: string[];
				/** Full-replace of the captured trips/costs; omit to leave them alone. */
				transportItems?: TransportItemInput[];
				updatedAt: string;
			};
	  }
	| { kind: "delete"; input: { id: string } }
	| {
			kind: "addParticipant" | "removeParticipant";
			input: {
				workSessionId: string;
				clientId: string;
				pivotAt: string;
				newWorkSessionId: string;
				updatedAt: string;
			};
	  }
	| {
			kind: "recordTrip";
			input: {
				id: string;
				workSessionId: string;
				distance: number;
				note?: string;
			};
	  }
	| {
			kind: "recordCost";
			input: {
				id: string;
				workSessionId: string;
				type: Exclude<LogTransportItemType, "DISTANCE">;
				amount: number;
				note?: string;
			};
	  }
	| {
			kind: "captureHandover";
			input: {
				workSessionId: string;
				precededByWorkSessionId: string;
				handoverType: HandoverType;
				interClientDistance?: number;
				interClientDuration?: number;
				updatedAt: string;
			};
	  };

interface TransportItemInput {
	id?: string;
	type: LogTransportItemType;
	amount: number;
	note?: string;
}

/**
 * An op queued before Sessions carried instants, in the old wall-clock shape.
 * It may still sit in a device's queue, so it replays as-is and the router
 * reads it in the Session's timezone (LEGACY_TIME_ZONE for a new Session).
 */
export type LegacyLogOp =
	| {
			kind: "start";
			input: {
				id: string;
				date: string;
				startTime: string;
				clientIds: string[];
				updatedAt: string;
			};
	  }
	| {
			kind: "end";
			input: { id: string; endTime: string; updatedAt: string };
	  }
	| {
			kind: "edit";
			input: {
				id: string;
				date: string;
				startTime: string;
				endTime: string | null;
				clientIds: string[];
				transportItems?: TransportItemInput[];
				updatedAt: string;
			};
	  }
	| {
			kind: "addParticipant" | "removeParticipant";
			input: {
				workSessionId: string;
				clientId: string;
				at: string;
				newWorkSessionId: string;
				updatedAt: string;
			};
	  };

export type QueuedLogOp = LogOp | LegacyLogOp;

export interface LogState {
	/** False until the persisted state has been loaded from IndexedDB. */
	hydrated: boolean;
	/** Sorted by startAt - the single source the UI renders from. */
	sessions: LogSession[];
	clients: LogClient[];
	/** Captures waiting to replay against the server, in tap order. */
	queue: QueuedLogOp[];
	online: boolean;
	syncing: boolean;
	/**
	 * Message of the most recent server *rejection* (not a network failure) -
	 * the offending op has been dropped and the next pull re-converges, but the
	 * Provider should see why a capture didn't stick.
	 */
	lastSyncError: string | null;
	/**
	 * Sessions this device auto-ended at 23:59 (left Open past their day) that
	 * the Provider hasn't reviewed yet - the Log tab nudges until the end time
	 * is confirmed or fixed.
	 */
	autoEnded: string[];
}

export const EMPTY_LOG_STATE: LogState = {
	hydrated: false,
	sessions: [],
	clients: [],
	queue: [],
	online: true,
	syncing: false,
	lastSyncError: null,
	autoEnded: []
};
