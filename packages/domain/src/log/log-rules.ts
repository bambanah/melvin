import { addDays, addHours, differenceInMinutes } from "date-fns";
import {
	LEGACY_TIME_ZONE,
	dayKeyIn,
	dayKeyOf,
	endsSameDayAfterStart,
	instantOf
} from "./log-time";

export class LogRuleError extends Error {
	constructor(
		readonly kind: "invalid" | "conflict" | "not_found",
		message?: string
	) {
		super(message);
		this.name = "LogRuleError";
	}
}

export const END_AFTER_START_MESSAGE =
	"End time must be after start time - Sessions can't cross midnight";
export const OPEN_SESSION_EDIT_MESSAGE =
	"Another Session is already Open - end it before leaving this one Open";

type Instant = Date | string;

export function assertEndsSameDayAfterStart(
	startAt: Instant,
	endAt: Instant,
	timeZone: string
) {
	if (!endsSameDayAfterStart(startAt, endAt, timeZone)) {
		throw new LogRuleError("invalid", END_AFTER_START_MESSAGE);
	}
}

/**
 * A start in either input shape, as an instant and the timezone it was
 * captured in. The wall-clock shape predates Sessions carrying a timezone and
 * reads in `fallbackTimeZone`.
 */
export function resolveStart(
	input: {
		startAt?: Date;
		timeZone?: string;
		date?: Date;
		startTime?: string;
	},
	fallbackTimeZone = LEGACY_TIME_ZONE
) {
	const timeZone = input.timeZone ?? fallbackTimeZone;
	const startAt =
		input.startAt ??
		instantOf(
			dayKeyOf(input.date as Date),
			input.startTime as string,
			timeZone
		);
	return { startAt, timeZone };
}

export const instantOnSessionDay = (
	session: { startAt: Date; timeZone: string },
	hhmm: string
) =>
	instantOf(
		dayKeyIn(session.startAt, session.timeZone),
		hhmm,
		session.timeZone
	);

/**
 * A day's Sessions are the ones whose day in their own timezone matches.
 * Timezones sit within 14 hours of UTC, so `dayWindow` pads the UTC day by
 * that much for a query and `isOnDay` makes the exact match per Session.
 */
export const dayWindow = (date: Date) => ({
	from: addHours(date, -14),
	to: addHours(addDays(date, 1), 14)
});

export const isOnDay =
	(date: Date) => (session: { startAt: Date; timeZone: string }) =>
		dayKeyIn(session.startAt, session.timeZone) === dayKeyOf(date);

/**
 * Last-write-wins on `updatedAt`: a capture that was tapped before the version
 * already stored is a delayed offline replay, and applying it would undo a
 * newer edit of the same Session.
 */
export const isStale = (
	session: { updatedAt: Date },
	tappedAt: Date | undefined
) => tappedAt !== undefined && session.updatedAt > tappedAt;

export function assertCanChangeParticipants(
	session: { startAt: Instant; endAt: Instant | null; timeZone: string },
	pivotAt: Instant
) {
	if (session.endAt !== null) {
		throw new LogRuleError(
			"conflict",
			"Participants can only change on an Open Session - edit the captured Sessions instead"
		);
	}
	if (!endsSameDayAfterStart(session.startAt, pivotAt, session.timeZone)) {
		throw new LogRuleError(
			"invalid",
			"The change must happen after the Session started"
		);
	}
}

export function participantsAfterChange(
	clientIds: string[],
	clientId: string,
	change: "add" | "remove"
): string[] {
	if (change === "add") {
		if (clientIds.includes(clientId)) {
			throw new LogRuleError(
				"invalid",
				"That Client is already in this Session"
			);
		}
		return [...clientIds, clientId];
	}

	const remaining = clientIds.filter((id) => id !== clientId);
	if (remaining.length === clientIds.length) {
		throw new LogRuleError("invalid", "That Client is not in this Session");
	}
	if (remaining.length === 0) {
		throw new LogRuleError(
			"invalid",
			"A Session needs at least one Client - delete it instead"
		);
	}
	return remaining;
}

export function handoverGapMinutes(
	preceding: { startAt: Date; endAt: Date | null; timeZone: string },
	session: { startAt: Date; timeZone: string }
): number {
	if (!preceding.endAt) {
		throw new LogRuleError(
			"conflict",
			"The previous Session is still Open - end it first"
		);
	}
	if (
		dayKeyIn(preceding.startAt, preceding.timeZone) !==
			dayKeyIn(session.startAt, session.timeZone) ||
		preceding.endAt > session.startAt
	) {
		throw new LogRuleError(
			"invalid",
			"A Handover links the previous Session to the one that starts after it on the same day"
		);
	}
	return differenceInMinutes(session.startAt, preceding.endAt);
}
