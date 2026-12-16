import { differenceInMinutes } from "date-fns";
import { parseUtcTime } from "../date-utils";
import { billableTravelDuration } from "../log-utils";
import type { DecimalLike, HandoverType } from "../types";
import { LogRuleError } from "./log-rules";
import { timeIn } from "./log-time";

export interface PromotableSession {
	id: string;
	startAt: Date;
	endAt: Date | null;
	timeZone: string;
	precededByWorkSessionId: string | null;
	handoverType: HandoverType | null;
	interClientDistance: DecimalLike | null;
	interClientDuration: DecimalLike | null;
	/**
	 * In a deterministic order: the first is the primary participant, whose
	 * Activity carries the Session's transport and joins the Trip.
	 */
	participants: { clientId: string }[];
	transportItems: unknown[];
}

export type ClosedSession = PromotableSession & { endAt: Date };

/** One participant row is solo; more is a group Session. */
export const isGroupSession = (session: { participants: unknown[] }) =>
	session.participants.length > 1;

export function promotableDay<S extends PromotableSession>(
	sessions: S[]
): (S & { endAt: Date })[] {
	if (sessions.length === 0) {
		throw new LogRuleError("invalid", "No Sessions to promote on this day");
	}
	const closed = sessions.filter(
		(session): session is S & { endAt: Date } => session.endAt !== null
	);
	if (closed.length !== sessions.length) {
		throw new LogRuleError(
			"conflict",
			"A Session that day is still Open - end it before promoting the day"
		);
	}
	return closed;
}

export function supportItemsForSessions(
	sessions: { id: string; participants: unknown[] }[],
	defaults: {
		defaultSupportItemId: string | null;
		defaultGroupSupportItemId: string | null;
	},
	overrides: Record<string, string> = {}
): Map<string, string> {
	const supportItemIdBySession = new Map<string, string>();
	for (const session of sessions) {
		const isGroup = isGroupSession(session);
		const supportItemId =
			overrides[session.id] ??
			(isGroup
				? defaults.defaultGroupSupportItemId
				: defaults.defaultSupportItemId);
		if (!supportItemId) {
			throw new LogRuleError(
				"invalid",
				isGroup
					? "Set a default group Support Item before promoting a group Session"
					: "Set a default Support Item before promoting"
			);
		}
		supportItemIdBySession.set(session.id, supportItemId);
	}
	return supportItemIdBySession;
}

export function assertSupportItemsFit(
	sessions: { id: string; participants: unknown[] }[],
	supportItemIdBySession: Map<string, string>,
	supportItemById: Map<string, { isGroup: boolean | null }>
) {
	for (const session of sessions) {
		const item = supportItemById.get(
			supportItemIdBySession.get(session.id) as string
		);
		if (!item) throw new LogRuleError("not_found");

		const isGroup = isGroupSession(session);
		if (isGroup !== (item.isGroup === true)) {
			throw new LogRuleError(
				"invalid",
				isGroup
					? "A group Session needs a group Support Item"
					: "A solo Session can't bill a group Support Item"
			);
		}
	}
}

export interface HandoverLeg {
	fromSessionId: string;
	toSessionId: string;
	distance: number;
	duration: number;
}

/**
 * The day's inter-client legs. A leg exists only between adjacent Sessions
 * joined by a TRAVEL link; an IN_PLACE link records no driving. The billable
 * duration applies the gap clamp - entered time is warned about at capture
 * but never bills beyond what physically fit.
 */
export function handoverLegs(sessions: ClosedSession[]): HandoverLeg[] {
	const legs: HandoverLeg[] = [];
	for (let i = 1; i < sessions.length; i++) {
		const previous = sessions[i - 1];
		const session = sessions[i];
		if (
			session.precededByWorkSessionId !== previous.id ||
			session.handoverType !== "TRAVEL" ||
			session.interClientDistance === null
		) {
			continue;
		}
		const gapMinutes = differenceInMinutes(session.startAt, previous.endAt);
		const { duration } = billableTravelDuration(
			session.interClientDuration === null
				? null
				: Number(session.interClientDuration),
			gapMinutes
		);
		legs.push({
			fromSessionId: previous.id,
			toSessionId: session.id,
			distance: Number(session.interClientDistance),
			duration
		});
	}
	return legs;
}

export interface PromotedActivity<TransportItem> {
	clientId: string;
	supportItemId: string;
	date: Date;
	startTime: Date;
	endTime: Date;
	groupSize?: number;
	transportItems?: TransportItem[];
}

/**
 * One Activity per participant, in Session order. Activities keep a plain
 * date and wall-clock times - the ones the Provider saw where the work
 * happened - so rate boundaries never need a timezone. The primary
 * participant's Activity carries the Session's trips and costs: mirrors share
 * the support time, not the transport.
 */
export function promotedActivities<S extends ClosedSession>(
	sessions: S[],
	supportItemIdBySession: Map<string, string>,
	date: Date
): {
	activities: PromotedActivity<S["transportItems"][number]>[];
	primarySessionIdByIndex: Map<number, string>;
} {
	const activities: PromotedActivity<S["transportItems"][number]>[] = [];
	const primarySessionIdByIndex = new Map<number, string>();

	const wallClock = new Map(
		sessions.map((session) => {
			const startTime = parseUtcTime(timeIn(session.startAt, session.timeZone));
			const endTime = parseUtcTime(timeIn(session.endAt, session.timeZone));
			// When clocks go back, a Session's wall-clock end can fall before its
			// start; that can't bill, so it needs an edit.
			if (endTime <= startTime) {
				throw new LogRuleError(
					"invalid",
					"A Session that day spans the clocks going back - edit its times before promoting the day"
				);
			}
			return [session.id, { startTime, endTime }];
		})
	);

	for (const session of sessions) {
		const supportItemId = supportItemIdBySession.get(session.id);
		const times = wallClock.get(session.id);
		if (!supportItemId || !times) continue;
		const { startTime, endTime } = times;
		const groupSize = isGroupSession(session)
			? session.participants.length
			: undefined;

		for (const [index, participant] of session.participants.entries()) {
			const isPrimary = index === 0;
			if (isPrimary) {
				primarySessionIdByIndex.set(activities.length, session.id);
			}
			activities.push({
				clientId: participant.clientId,
				supportItemId,
				date,
				startTime,
				endTime,
				groupSize,
				transportItems: isPrimary
					? (session.transportItems as S["transportItems"][number][])
					: undefined
			});
		}
	}

	return { activities, primarySessionIdByIndex };
}
