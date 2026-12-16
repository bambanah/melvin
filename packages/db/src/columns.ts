import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { customType, text, timestamp } from "drizzle-orm/pg-core";

export type DecimalInput = number | string | { toString(): string };

export function normalizeDecimal(value: string): string {
	if (!value.includes(".") || /e/i.test(value)) return value;
	const trimmed = value.replace(/0+$/, "").replace(/\.$/, "");
	return trimmed === "-0" ? "0" : trimmed;
}

/** A decimal column's write value: numbers and Decimal-likes as their string. */
export function toDecimal<T extends DecimalInput | null | undefined>(
	value: T
): T extends DecimalInput ? string : Exclude<T, DecimalInput> {
	return (
		value === null || value === undefined ? value : String(value)
	) as T extends DecimalInput ? string : Exclude<T, DecimalInput>;
}

export const decimal = customType<{
	data: string;
	driverData: string | number;
}>({
	dataType: () => "numeric(65, 30)",
	fromDriver: (value) => normalizeDecimal(String(value))
});

export const timeOfDay = customType<{
	data: Date;
	driverData: string;
	config: { precision?: number };
}>({
	dataType: (config) =>
		config?.precision === undefined ? "time" : `time(${config.precision})`,
	toDriver: (value) => value.toISOString().slice(11, 23),
	fromDriver: (value) => new Date(`1970-01-01T${value}Z`)
});

let idCounter = 0;

/**
 * Prisma's cuid layout - "c", the millisecond timestamp, a counter, then
 * randomness - so new ids sort after existing ones and in creation order.
 */
export function createId(): string {
	idCounter = (idCounter + 1) % 36 ** 4;
	const random = BigInt(`0x${randomBytes(8).toString("hex")}`)
		.toString(36)
		.padStart(13, "0")
		.slice(-12);
	return `c${Date.now().toString(36).padStart(8, "0")}${idCounter.toString(36).padStart(4, "0")}${random}`;
}

export const id = () =>
	text()
		.primaryKey()
		.$defaultFn(() => createId());

export const instant = (name?: string) =>
	name
		? timestamp(name, { precision: 3, mode: "date" })
		: timestamp({ precision: 3, mode: "date" });

export const createdAt = (name?: string) =>
	instant(name)
		.default(sql`CURRENT_TIMESTAMP`)
		.notNull();

export const updatedAt = () =>
	instant()
		.default(sql`CURRENT_TIMESTAMP`)
		.notNull()
		.$onUpdate(() => new Date());
