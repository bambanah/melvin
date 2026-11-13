import { round } from "./generic-utils";

import { TZDate, tz } from "@date-fns/tz";
import {
	addDays,
	differenceInMinutes,
	format,
	getHours,
	getMinutes,
	isSameDay,
	isWeekend,
	parse,
	setHours,
	setMinutes
} from "date-fns";

/**
 * A UTC-anchored view of an instant - the single place the `"UTC"` timezone
 * lives. Use it to read wall-clock fields (`getHours`, `getDay`, ...) or to
 * `format`/`toISOString` an instant as UTC, regardless of the viewer's zone.
 */
export const utcDate = (value: Date | string | number): TZDate =>
	new TZDate(new Date(value), "UTC");

/**
 * Parses an `HH:mm` wall-clock string into a UTC-anchored Date on the epoch
 * day (1970-01-01). The date portion is irrelevant to callers - only the
 * time-of-day is ever read back - so the epoch reference keeps it deterministic.
 * A missing time yields an Invalid Date, matching the prior dayjs behaviour.
 */
export const parseUtcTime = (time: string | undefined): Date =>
	time === undefined
		? new Date(NaN)
		: parse(time, "HH:mm", new TZDate(0, "UTC"), { in: tz("UTC") });

/** A stored time as an `HH:mm` wall-clock string, e.g. "14:35". */
export const toHHmm = (time: Date) => format(utcDate(time), "HH:mm");

export function getDuration(startTime: Date, endTime: Date): number {
	const diffInMinutes = differenceInMinutes(endTime, startTime);

	if (diffInMinutes < 0) {
		throw new Error(
			`getDuration: endTime ${endTime.toISOString()} precedes startTime ${startTime.toISOString()}`
		);
	}

	const diffInHours = diffInMinutes / 60;

	return diffInHours;
}

export function formatActivityDuration(startTime: Date, endTime: Date): string {
	try {
		return formatDuration(getDuration(startTime, endTime));
	} catch {
		return "invalid time";
	}
}

export const formatDuration = (duration: number) => {
	const hourItem = setMinutes(
		setHours(new Date(), duration),
		round((duration % 1) * 60, 0)
	);

	let durationString = "";

	const hours = getHours(hourItem);
	const minutes = getMinutes(hourItem);
	if (hours > 0) durationString += `${hours} hour${hours === 1 ? "" : "s"}`;

	if (minutes > 0)
		durationString = `${
			durationString.length > 0 ? `${durationString}, ` : ""
		}${minutes} min${minutes === 1 ? "" : "s"}`;

	return durationString;
};

const HOLIDAYS = new Set(["01/01", "26/01", "25/04", "25/12", "26/12"]);

/** Easter Sunday, by the anonymous Gregorian algorithm. */
const easterSunday = (year: number) => {
	const a = year % 19;
	const b = Math.floor(year / 100);
	const c = year % 100;
	const d = Math.floor(b / 4);
	const e = b % 4;
	const f = Math.floor((b + 8) / 25);
	const g = Math.floor((b - f + 1) / 3);
	const h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4);
	const k = c % 4;
	const l = (32 + 2 * e + 2 * i - h - k) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const month = Math.floor((h + l - 7 * m + 114) / 31);
	const day = ((h + l - 7 * m + 114) % 31) + 1;
	return new Date(year, month - 1, day);
};

/** Holidays observed on the next free weekday when they fall on a weekend. */
const SUBSTITUTED = ["01/01", "26/01", "25/12", "26/12"];

const substituteHolidays = (year: number) => {
	const taken: Date[] = [];
	for (const key of SUBSTITUTED) {
		let date = parse(`${key}/${year}`, "dd/MM/yyyy", new Date());
		if (!isWeekend(date)) continue;
		do date = addDays(date, 1);
		while (
			isWeekend(date) ||
			HOLIDAYS.has(format(date, "dd/MM")) ||
			taken.some((t) => isSameDay(t, date))
		);
		taken.push(date);
	}
	return taken;
};

/**
 * National public holidays: fixed dates, their weekend substitutes, and Good
 * Friday and Easter Monday.
 */
export function isHoliday(date: Date | string) {
	const day = new Date(date);
	if (HOLIDAYS.has(format(day, "dd/MM"))) return true;
	const year = day.getFullYear();
	const easter = easterSunday(year);
	return [
		addDays(easter, -2),
		addDays(easter, 1),
		...substituteHolidays(year)
	].some((holiday) => isSameDay(day, holiday));
}

/**
 * Strips the timezone from a locally instantiated Date object.
 * @param date A Date object with timezone offset
 * @returns Date object reset to UTC without changing the time
 */
export const stripTimezone = (date: Date) => {
	return new Date(
		Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0)
	);
};

/** Whether a stored date falls after today, i.e. the work isn't delivered yet. */
export const isAfterToday = (date: Date | string) =>
	new Date(date) > stripTimezone(new Date());

/** A stored time span, e.g. "2:35pm - 4:35pm". */
export const formatTimeSpan = (startTime: Date, endTime: Date) =>
	`${format(utcDate(startTime), "h:mmaaa")} - ${format(utcDate(endTime), "h:mmaaa")}`;
