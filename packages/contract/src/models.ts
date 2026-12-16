import type { DecimalLike } from "@melvin/domain/types";
import { z } from "zod";

const isDecimalLike = (value: unknown): value is DecimalLike =>
	typeof value === "number" ||
	typeof value === "string" ||
	(typeof value === "object" && value !== null && "toNumber" in value);

export const decimal = z.codec(
	z.custom<DecimalLike>(isDecimalLike),
	z.string(),
	{
		decode: (value) => value.toString(),
		encode: (value) => value
	}
);

export const bigintString = z.codec(z.bigint(), z.string(), {
	decode: (value) => value.toString(),
	encode: (value) => BigInt(value)
});

export const invoiceStatusSchema = z.enum(["CREATED", "SENT", "PAID"]);
export const InvoiceStatus = invoiceStatusSchema.enum;
export type InvoiceStatus = z.infer<typeof invoiceStatusSchema>;

export const rateTypeSchema = z.enum(["KM", "HOUR"]);
export const RateType = rateTypeSchema.enum;
export type RateType = z.infer<typeof rateTypeSchema>;

export const transportTypeSchema = z.enum([
	"DISTANCE",
	"PARKING",
	"TOLL",
	"OTHER"
]);
export type TransportType = z.infer<typeof transportTypeSchema>;

export const handoverTypeSchema = z.enum(["TRAVEL", "IN_PLACE"]);
export type HandoverType = z.infer<typeof handoverTypeSchema>;

export const clientModel = z.object({
	id: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	name: z.string(),
	number: z.string().nullable(),
	invoiceEmail: z.string().nullable(),
	active: z.boolean(),
	distanceToClient: decimal.nullable(),
	travelTimeToClient: decimal.nullable(),
	transitRatePerKm: decimal.nullable(),
	billTo: z.string().nullable(),
	invoiceNumberPrefix: z.string().nullable(),
	ownerId: z.string()
});

export const supportItemModel = z.object({
	id: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	description: z.string(),
	rateType: rateTypeSchema,
	isGroup: z.boolean().nullable(),
	weekdayCode: z.string(),
	weeknightCode: z.string().nullable(),
	saturdayCode: z.string().nullable(),
	sundayCode: z.string().nullable(),
	weekdayRate: decimal,
	weeknightRate: decimal.nullable(),
	saturdayRate: decimal.nullable(),
	sundayRate: decimal.nullable(),
	ownerId: z.string()
});

export const supportItemRatesModel = z.object({
	id: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	ownerId: z.string(),
	supportItemId: z.string(),
	clientId: z.string().nullable(),
	weekdayRate: decimal.nullable(),
	weeknightRate: decimal.nullable(),
	saturdayRate: decimal.nullable(),
	sundayRate: decimal.nullable()
});

export const invoiceModel = z.object({
	id: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	sentAt: z.date().nullable(),
	paidAt: z.date().nullable(),
	invoiceNo: z.string(),
	billTo: z.string().nullable(),
	date: z.date(),
	status: invoiceStatusSchema,
	clientId: z.string(),
	ownerId: z.string()
});

export const transportItemModel = z.object({
	id: z.string(),
	type: transportTypeSchema,
	amount: decimal,
	note: z.string().nullable()
});

export const activityModel = z.object({
	id: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	date: z.date(),
	startTime: z.date().nullable(),
	endTime: z.date().nullable(),
	transitDuration: decimal.nullable(),
	transitDistance: decimal.nullable(),
	itemDistance: z.number().nullable(),
	groupSize: z.number().nullable(),
	ownerId: z.string().nullable(),
	clientId: z.string().nullable(),
	supportItemId: z.string(),
	invoiceId: z.string().nullable(),
	tripId: z.string().nullable()
});

export const interClientLegModel = z.object({
	id: z.string(),
	tripId: z.string(),
	fromActivityId: z.string(),
	toActivityId: z.string(),
	distance: decimal,
	duration: decimal
});

export const tripModel = z.object({
	id: z.string(),
	createdAt: z.date(),
	updatedAt: z.date(),
	date: z.date(),
	ownerId: z.string()
});

export const regularTimeModel = z.object({
	clientId: z.string(),
	startTime: z.date(),
	endTime: z.date(),
	supportItemId: z.string(),
	claimsTravel: z.boolean()
});

export const listPage = <T extends z.ZodRawShape>(items: T) =>
	z.object({ ...items, nextCursor: z.string().optional() });
