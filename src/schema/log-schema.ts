import { isTimeZone } from "@/lib/log/log-time";
import { z } from "zod";

export const timeOfDaySchema = z
	.string()
	.regex(/^\d{2}:\d{2}$/, "Time must be HH:mm");

// Rule messages shared by the router and the on-device store, which mirrors
// the router's guards at tap time - one wording for both rejections.
export const END_AFTER_START_MESSAGE =
	"End time must be after start time - Sessions can't cross midnight";
export const OPEN_SESSION_EDIT_MESSAGE =
	"Another Session is already Open - end it before leaving this one Open";

// Mirrors ActivityTransportItem: a logged trip is a DISTANCE item (km),
// parking/toll/other are flat Transport Expenses (dollars).
export const workSessionTransportItemSchema = z.object({
	id: z.string().optional(),
	type: z.enum(["DISTANCE", "PARKING", "TOLL", "OTHER"]),
	amount: z.number().min(0),
	note: z.string().optional()
});

export const timeZoneSchema = z
	.string()
	.refine(isTimeZone, "Timezone must be an IANA timezone name");

const clientIdsSchema = z
	.array(z.string())
	.min(1, "A Session needs at least one Client")
	.refine(
		(ids) => new Set(ids).size === ids.length,
		"Session Clients must be distinct"
	);

// Log mutation inputs only ever change additively: a device can replay
// mutations it queued offline against a newer server. Sessions are captured
// as instants with the device's IANA timezone; the older wall-clock shape
// (`date` + "HH:mm" times) is still accepted and read in LEGACY_TIME_ZONE.
const WALL_CLOCK_OR_INSTANT_MESSAGE =
	"Give the start as an instant, or as a date and time";

// All Log writes accept a client-generated id (minted on-device, a UUID in
// practice) so offline captures have stable identity when the sync client
// replays them.
export const workSessionStartSchema = z
	.object({
		id: z.string().optional(),
		startAt: z.date().optional(),
		timeZone: timeZoneSchema.optional(),
		date: z.date().optional(),
		startTime: timeOfDaySchema.optional(),
		// The client's tap-time stamp: offline captures are stamped when made,
		// not when they sync, and last-write-wins compares these stamps.
		updatedAt: z.date().optional(),
		clientIds: clientIdsSchema
	})
	.refine(
		(data) =>
			data.startAt !== undefined ||
			(data.date !== undefined && data.startTime !== undefined),
		{ message: WALL_CLOCK_OR_INSTANT_MESSAGE, path: ["startAt"] }
	);
export type WorkSessionStartSchema = z.infer<typeof workSessionStartSchema>;

// Full-replace upsert: covers correcting any field of a captured Session and
// backfilling a past-dated one with typed times. `updatedAt` is the client's
// stamp for last-write-wins conflict resolution on offline replays.
// `transportItems` replaces the Session's trips and costs when provided;
// omitting it leaves them untouched. With `startAt`, a missing `endAt` leaves
// the Session Open, as a missing `endTime` does in the wall-clock shape.
export const workSessionEditSchema = z
	.object({
		id: z.string(),
		startAt: z.date().optional(),
		endAt: z.date().nullish(),
		timeZone: timeZoneSchema.optional(),
		date: z.date().optional(),
		startTime: timeOfDaySchema.optional(),
		endTime: timeOfDaySchema.nullish(),
		updatedAt: z.date().optional(),
		clientIds: clientIdsSchema,
		transportItems: z.array(workSessionTransportItemSchema).optional()
	})
	.refine(
		(data) =>
			data.startAt !== undefined ||
			(data.date !== undefined && data.startTime !== undefined),
		{ message: WALL_CLOCK_OR_INSTANT_MESSAGE, path: ["startAt"] }
	);
export type WorkSessionEditSchema = z.infer<typeof workSessionEditSchema>;

export const workSessionEndSchema = z
	.object({
		id: z.string(),
		endAt: z.date().optional(),
		endTime: timeOfDaySchema.optional(),
		updatedAt: z.date().optional()
	})
	.refine((data) => data.endAt !== undefined || data.endTime !== undefined, {
		message: "Give the end as an instant or a time",
		path: ["endAt"]
	});

export const participantChangeSchema = z
	.object({
		workSessionId: z.string(),
		clientId: z.string(),
		pivotAt: z.date().optional(),
		at: timeOfDaySchema.optional(),
		// Client-generated id for the Session opened at the pivot, so an offline
		// replay of the same composition change never splits twice.
		newWorkSessionId: z.string().optional(),
		// Tap-time stamp for both touched rows - see captureHandoverSchema.
		updatedAt: z.date().optional()
	})
	.refine((data) => data.pivotAt !== undefined || data.at !== undefined, {
		message: "Give the change as an instant or a time",
		path: ["pivotAt"]
	});
export type ParticipantChangeSchema = z.infer<typeof participantChangeSchema>;

// Captured at the *next* Start, once both sides of the gap are known. A
// TRAVEL Handover requires the driven distance; the duration is optional and
// defaults to the gap (clamped to the Travel Time Cap) at Promotion. An
// IN_PLACE Handover records no driving.
export const captureHandoverSchema = z
	.object({
		workSessionId: z.string(),
		precededByWorkSessionId: z.string(),
		handoverType: z.enum(["TRAVEL", "IN_PLACE"]),
		interClientDistance: z.number().positive().optional(),
		interClientDuration: z.number().min(0).nullish(),
		// Tap-time stamp. Every write that touches a WorkSession row must carry
		// it: letting @updatedAt default to sync-arrival time would make any
		// later-queued op with an earlier tap stamp look stale and be dropped
		// by last-write-wins.
		updatedAt: z.date().optional()
	})
	.refine(
		(data) =>
			data.handoverType !== "TRAVEL" || data.interClientDistance !== undefined,
		{
			message: "Distance is required for a travel Handover",
			path: ["interClientDistance"]
		}
	);
export type CaptureHandoverSchema = z.infer<typeof captureHandoverSchema>;
