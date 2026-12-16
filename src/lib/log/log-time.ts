// Time helpers for the Log. A Session is stored as instants plus the IANA
// timezone of the device that captured it; its day key ("yyyy-MM-dd") and
// wall-clock times ("HH:mm") always derive from those in the Session's own
// timezone, so they stay right across daylight saving changes and borders.
import { utcDate } from "@/lib/date-utils";
import { TZDate } from "@date-fns/tz";
import { differenceInMinutes, format } from "date-fns";

/**
 * The timezone of Sessions captured before Sessions carried one, and of Log
 * ops still queued in that old wall-clock shape.
 */
export const LEGACY_TIME_ZONE = "Australia/Brisbane";

export const deviceTimeZone = () =>
	Intl.DateTimeFormat().resolvedOptions().timeZone;

export const isTimeZone = (timeZone: string) => {
	try {
		new Intl.DateTimeFormat("en", { timeZone });
		return true;
	} catch {
		return false;
	}
};

type Instant = Date | string;

/** The day key of an instant, as seen in `timeZone`. */
export const dayKeyIn = (instant: Instant, timeZone: string) =>
	format(new TZDate(new Date(instant), timeZone), "yyyy-MM-dd");

/** The "HH:mm" wall-clock time of an instant, as seen in `timeZone`. */
export const timeIn = (instant: Instant, timeZone: string) =>
	format(new TZDate(new Date(instant), timeZone), "HH:mm");

export const todayKeyIn = (timeZone: string) => dayKeyIn(new Date(), timeZone);

/** The instant a wall clock in `timeZone` shows `hhmm` on day `dayKey`. */
export function instantOf(dayKey: string, hhmm: string, timeZone: string) {
	const [year, month, day] = dayKey.split("-").map(Number);
	const [hours, minutes] = hhmm.split(":").map(Number);
	return new Date(
		TZDate.tz(timeZone, year, month - 1, day, hours, minutes).getTime()
	);
}

/**
 * The instant a picked time stands for. A time left at the current minute is
 * the tap itself, stamped to the second; any other time is that wall-clock
 * minute on `dayKey`.
 */
export function pickedInstant(dayKey: string, hhmm: string, timeZone: string) {
	const now = new Date();
	if (dayKey === dayKeyIn(now, timeZone) && hhmm === timeIn(now, timeZone)) {
		return now;
	}
	return instantOf(dayKey, hhmm, timeZone);
}

/**
 * Sessions never cross midnight where the Provider was working: an end must
 * come after the start and fall on the same day in the Session's timezone.
 */
export const endsSameDayAfterStart = (
	startAt: Instant,
	endAt: Instant,
	timeZone: string
) =>
	new Date(endAt) > new Date(startAt) &&
	dayKeyIn(endAt, timeZone) === dayKeyIn(startAt, timeZone);

/** Day key of a UTC-midnight date column value. */
export const dayKeyOf = (date: Date) => format(utcDate(date), "yyyy-MM-dd");

/** ISO stamp of the current tap, carried as `updatedAt` for last-write-wins. */
export const nowStamp = () => new Date().toISOString();

/** Whole minutes from one instant to a later one, clamped at zero. */
export const minutesBetween = (from: Instant, to: Instant) =>
	Math.max(differenceInMinutes(new Date(to), new Date(from)), 0);

export const minutesSince = (from: Instant) => minutesBetween(from, new Date());

export const formatDayKey = (key: string, pattern = "EEEE d MMM") =>
	format(utcDate(key), pattern);

export const formatMinutes = (minutes: number) =>
	minutes >= 60
		? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
		: `${minutes}m`;
