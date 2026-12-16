import {
	boolean,
	date,
	foreignKey,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	bigint,
	uniqueIndex,
	type AnyPgColumn,
	type PgTableExtraConfigValue
} from "drizzle-orm/pg-core";
import {
	createdAt,
	decimal,
	id,
	instant,
	timeOfDay,
	updatedAt
} from "./columns";

export const invoiceStatus = pgEnum("InvoiceStatus", [
	"CREATED",
	"SENT",
	"PAID"
]);
export const rateType = pgEnum("RateType", ["KM", "HOUR"]);
export const activityTransportType = pgEnum("ActivityTransportType", [
	"DISTANCE",
	"PARKING",
	"TOLL",
	"OTHER"
]);
export const handoverType = pgEnum("HandoverType", ["TRAVEL", "IN_PLACE"]);

const authUpdatedAt = () =>
	instant()
		.notNull()
		.$onUpdate(() => new Date());

export const account = pgTable(
	"Account",
	{
		id: id(),
		accountId: text().notNull(),
		providerId: text().notNull(),
		userId: text().notNull(),
		accessToken: text(),
		refreshToken: text(),
		idToken: text(),
		accessTokenExpiresAt: instant(),
		refreshTokenExpiresAt: instant(),
		scope: text(),
		password: text(),
		createdAt: createdAt(),
		updatedAt: authUpdatedAt()
	},
	(t) => [
		uniqueIndex("Account_providerId_accountId_key").on(
			t.providerId,
			t.accountId
		),
		index("Account_userId_idx").on(t.userId),
		foreignKey({
			name: "Account_userId_fkey",
			columns: [t.userId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const session = pgTable(
	"Session",
	{
		id: id(),
		token: text().notNull(),
		expiresAt: instant().notNull(),
		ipAddress: text(),
		userAgent: text(),
		userId: text().notNull(),
		createdAt: createdAt(),
		updatedAt: authUpdatedAt()
	},
	(t) => [
		uniqueIndex("Session_token_key").on(t.token),
		index("Session_userId_idx").on(t.userId),
		foreignKey({
			name: "Session_userId_fkey",
			columns: [t.userId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const verification = pgTable(
	"Verification",
	{
		id: id(),
		identifier: text().notNull(),
		value: text().notNull(),
		expiresAt: instant().notNull(),
		createdAt: createdAt(),
		updatedAt: authUpdatedAt()
	},
	(t) => [index("Verification_identifier_idx").on(t.identifier)]
);

export const user = pgTable(
	"User",
	{
		id: id(),
		email: text().notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		name: text().notNull(),
		emailVerified: boolean().default(false).notNull(),
		image: text(),
		abn: bigint({ mode: "bigint" }),
		bankName: text(),
		bankNumber: bigint({ mode: "bigint" }),
		bsb: integer(),
		transitRatePerKm: decimal().default("0.99").notNull(),
		defaultSupportItemId: text(),
		defaultGroupSupportItemId: text()
	},
	(t): PgTableExtraConfigValue[] => [
		uniqueIndex("User_email_key").on(t.email),
		index("User_defaultSupportItemId_idx").on(t.defaultSupportItemId),
		index("User_defaultGroupSupportItemId_idx").on(t.defaultGroupSupportItemId),
		foreignKey({
			name: "User_defaultSupportItemId_fkey",
			columns: [t.defaultSupportItemId],
			foreignColumns: [supportItem.id]
		})
			.onUpdate("cascade")
			.onDelete("set null"),
		foreignKey({
			name: "User_defaultGroupSupportItemId_fkey",
			columns: [t.defaultGroupSupportItemId],
			foreignColumns: [supportItem.id]
		})
			.onUpdate("cascade")
			.onDelete("set null")
	]
);

export const client = pgTable(
	"Client",
	{
		id: id(),
		createdAt: createdAt("created"),
		updatedAt: updatedAt(),
		name: text().notNull(),
		number: text(),
		invoiceEmail: text(),
		active: boolean().default(true).notNull(),
		distanceToClient: decimal("defaultTransitDistance"),
		travelTimeToClient: decimal("defaultTransitTime"),
		transitRatePerKm: decimal(),
		billTo: text(),
		invoiceNumberPrefix: text(),
		ownerId: text().notNull()
	},
	(t) => [
		index("Client_ownerId_idx").on(t.ownerId),
		foreignKey({
			name: "Client_ownerId_fkey",
			columns: [t.ownerId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

/**
 * A Client's usual work, applied to chosen dates to create Activities. A row
 * exists only while one is set - clearing it deletes the row.
 */
export const regularTime = pgTable(
	"RegularTime",
	{
		clientId: text().primaryKey(),
		startTime: timeOfDay({ precision: 6 }).notNull(),
		endTime: timeOfDay({ precision: 6 }).notNull(),
		supportItemId: text().notNull(),
		claimsTravel: boolean().notNull()
	},
	(t) => [
		index("RegularTime_supportItemId_idx").on(t.supportItemId),
		foreignKey({
			name: "RegularTime_clientId_fkey",
			columns: [t.clientId],
			foreignColumns: [client.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "RegularTime_supportItemId_fkey",
			columns: [t.supportItemId],
			foreignColumns: [supportItem.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const invoice = pgTable(
	"Invoice",
	{
		id: id(),
		createdAt: createdAt("created"),
		updatedAt: updatedAt(),
		sentAt: instant(),
		paidAt: instant(),
		invoiceNo: text().notNull(),
		billTo: text(),
		date: instant().notNull(),
		status: invoiceStatus().default("CREATED").notNull(),
		clientId: text().notNull(),
		ownerId: text().notNull()
	},
	(t) => [
		index("Invoice_clientId_idx").on(t.clientId),
		index("Invoice_ownerId_idx").on(t.ownerId),
		foreignKey({
			name: "Invoice_clientId_fkey",
			columns: [t.clientId],
			foreignColumns: [client.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "Invoice_ownerId_fkey",
			columns: [t.ownerId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const invoiceVersion = pgTable(
	"InvoiceVersion",
	{
		id: id(),
		createdAt: createdAt(),
		invoiceId: text().notNull(),
		/** 1-based; the display suffix derives from this. */
		versionNumber: integer().notNull(),
		/** The freeze moment. */
		sentAt: instant().notNull(),
		/** Stamped by markPaid; survives amendment. */
		paidAt: instant(),
		/** Denormalised for lists and owing queries. */
		total: decimal().notNull(),
		/** The full frozen document, validated by its zod schema on read. */
		content: jsonb().notNull()
	},
	(t) => [
		uniqueIndex("InvoiceVersion_invoiceId_versionNumber_key").on(
			t.invoiceId,
			t.versionNumber
		),
		index("InvoiceVersion_invoiceId_idx").on(t.invoiceId),
		foreignKey({
			name: "InvoiceVersion_invoiceId_fkey",
			columns: [t.invoiceId],
			foreignColumns: [invoice.id]
		})
			.onUpdate("cascade")
			.onDelete("restrict")
	]
);

export const activity = pgTable(
	"Activity",
	{
		id: id(),
		createdAt: createdAt("created"),
		updatedAt: updatedAt(),
		date: date({ mode: "date" }).notNull(),
		startTime: timeOfDay(),
		endTime: timeOfDay(),
		transitDuration: decimal(),
		transitDistance: decimal(),
		itemDistance: integer(),
		groupSize: integer(),
		ownerId: text(),
		clientId: text(),
		supportItemId: text().notNull(),
		invoiceId: text(),
		tripId: text()
	},
	(t) => [
		index("Activity_ownerId_idx").on(t.ownerId),
		index("Activity_ownerId_date_startTime_idx").on(
			t.ownerId,
			t.date,
			t.startTime
		),
		index("Activity_clientId_idx").on(t.clientId),
		index("Activity_supportItemId_idx").on(t.supportItemId),
		index("Activity_invoiceId_idx").on(t.invoiceId),
		index("Activity_tripId_idx").on(t.tripId),
		foreignKey({
			name: "Activity_ownerId_fkey",
			columns: [t.ownerId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "Activity_clientId_fkey",
			columns: [t.clientId],
			foreignColumns: [client.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "Activity_supportItemId_fkey",
			columns: [t.supportItemId],
			foreignColumns: [supportItem.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "Activity_invoiceId_fkey",
			columns: [t.invoiceId],
			foreignColumns: [invoice.id]
		})
			.onUpdate("cascade")
			.onDelete("set null"),
		foreignKey({
			name: "Activity_tripId_fkey",
			columns: [t.tripId],
			foreignColumns: [trip.id]
		})
			.onUpdate("cascade")
			.onDelete("set null")
	]
);

export const trip = pgTable(
	"Trip",
	{
		id: id(),
		createdAt: createdAt("created"),
		updatedAt: updatedAt(),
		date: date({ mode: "date" }).notNull(),
		ownerId: text().notNull()
	},
	(t) => [
		index("Trip_ownerId_idx").on(t.ownerId),
		index("Trip_ownerId_date_idx").on(t.ownerId, t.date),
		foreignKey({
			name: "Trip_ownerId_fkey",
			columns: [t.ownerId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const interClientLeg = pgTable(
	"InterClientLeg",
	{
		id: id(),
		tripId: text().notNull(),
		fromActivityId: text().notNull(),
		toActivityId: text().notNull(),
		distance: decimal().notNull(),
		duration: decimal().notNull()
	},
	(t) => [
		index("InterClientLeg_tripId_idx").on(t.tripId),
		foreignKey({
			name: "InterClientLeg_tripId_fkey",
			columns: [t.tripId],
			foreignColumns: [trip.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const supportItem = pgTable(
	"SupportItem",
	{
		id: id(),
		createdAt: createdAt("created"),
		updatedAt: updatedAt(),
		description: text().notNull(),
		rateType: rateType().default("HOUR").notNull(),
		isGroup: boolean(),
		weekdayCode: text().notNull(),
		weeknightCode: text(),
		saturdayCode: text(),
		sundayCode: text(),
		weekdayRate: decimal().notNull(),
		weeknightRate: decimal(),
		saturdayRate: decimal(),
		sundayRate: decimal(),
		ownerId: text().notNull()
	},
	(t): PgTableExtraConfigValue[] => [
		index("SupportItem_ownerId_idx").on(t.ownerId),
		foreignKey({
			name: "SupportItem_ownerId_fkey",
			columns: [t.ownerId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const supportItemRates = pgTable(
	"SupportItemRates",
	{
		id: id(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		ownerId: text().notNull(),
		supportItemId: text().notNull(),
		clientId: text(),
		weekdayRate: decimal(),
		weeknightRate: decimal(),
		saturdayRate: decimal(),
		sundayRate: decimal()
	},
	(t) => [
		index("SupportItemRates_supportItemId_idx").on(t.supportItemId),
		index("SupportItemRates_ownerId_idx").on(t.ownerId),
		index("SupportItemRates_clientId_idx").on(t.clientId),
		foreignKey({
			name: "SupportItemRates_ownerId_fkey",
			columns: [t.ownerId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "SupportItemRates_supportItemId_fkey",
			columns: [t.supportItemId],
			foreignColumns: [supportItem.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "SupportItemRates_clientId_fkey",
			columns: [t.clientId],
			foreignColumns: [client.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

/**
 * Domain term "Session" - the code name avoids the auth Session table. A
 * captured unit of field work: ephemeral, deleted when a day is promoted into
 * Activities. `id` is client-generated (minted on-device, a UUID in practice)
 * so offline creates have stable identity across sync replays.
 *
 * `startAt`/`endAt` are instants stamped on the capturing device, with that
 * device's IANA timezone at the Session's start; the Session's date and
 * wall-clock times derive from these in its own timezone. A null `endAt` is an
 * Open Session.
 *
 * Handover fields live on the later Session. A TRAVEL handover carries the
 * driven distance (required) and an optional entered duration (defaulted from
 * the gap at Promotion when null); an IN_PLACE handover records no driving -
 * it marks a participant composition change at the pivot instant.
 */
export const workSession = pgTable(
	"WorkSession",
	{
		id: id(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		startAt: instant().notNull(),
		endAt: instant(),
		timeZone: text().notNull(),
		ownerId: text().notNull(),
		precededByWorkSessionId: text(),
		handoverType: handoverType(),
		interClientDistance: decimal(),
		interClientDuration: decimal()
	},
	(t) => [
		uniqueIndex("WorkSession_precededByWorkSessionId_key").on(
			t.precededByWorkSessionId
		),
		index("WorkSession_ownerId_idx").on(t.ownerId),
		index("WorkSession_ownerId_startAt_idx").on(t.ownerId, t.startAt),
		foreignKey({
			name: "WorkSession_ownerId_fkey",
			columns: [t.ownerId],
			foreignColumns: [user.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "WorkSession_precededByWorkSessionId_fkey",
			columns: [t.precededByWorkSessionId],
			foreignColumns: [t.id as AnyPgColumn]
		})
			.onUpdate("cascade")
			.onDelete("set null")
	]
);

/**
 * One row is solo; N rows are a group (groupSize derives from the count).
 * Composition is fixed for a Session's whole life - adding or removing a
 * participant splits into a new Session via an in-place Handover.
 */
export const workSessionParticipant = pgTable(
	"WorkSessionParticipant",
	{
		workSessionId: text().notNull(),
		clientId: text().notNull()
	},
	(t) => [
		primaryKey({
			name: "WorkSessionParticipant_pkey",
			columns: [t.workSessionId, t.clientId]
		}),
		index("WorkSessionParticipant_clientId_idx").on(t.clientId),
		foreignKey({
			name: "WorkSessionParticipant_workSessionId_fkey",
			columns: [t.workSessionId],
			foreignColumns: [workSession.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade"),
		foreignKey({
			name: "WorkSessionParticipant_clientId_fkey",
			columns: [t.clientId],
			foreignColumns: [client.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

/**
 * Mirrors ActivityTransportItem: a logged trip is a DISTANCE item (amount in
 * km); parking, toll and other are flat Transport Expenses (amount in dollars).
 */
export const workSessionTransportItem = pgTable(
	"WorkSessionTransportItem",
	{
		id: id(),
		workSessionId: text().notNull(),
		type: activityTransportType().notNull(),
		amount: decimal().notNull(),
		note: text()
	},
	(t) => [
		index("WorkSessionTransportItem_workSessionId_idx").on(t.workSessionId),
		foreignKey({
			name: "WorkSessionTransportItem_workSessionId_fkey",
			columns: [t.workSessionId],
			foreignColumns: [workSession.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export const activityTransportItem = pgTable(
	"ActivityTransportItem",
	{
		id: id(),
		activityId: text().notNull(),
		type: activityTransportType().notNull(),
		amount: decimal().notNull(),
		note: text()
	},
	(t) => [
		index("ActivityTransportItem_activityId_idx").on(t.activityId),
		foreignKey({
			name: "ActivityTransportItem_activityId_fkey",
			columns: [t.activityId],
			foreignColumns: [activity.id]
		})
			.onUpdate("cascade")
			.onDelete("cascade")
	]
);

export type User = typeof user.$inferSelect;
export type Client = typeof client.$inferSelect;
export type Invoice = typeof invoice.$inferSelect;
export type InvoiceVersion = typeof invoiceVersion.$inferSelect;
export type Activity = typeof activity.$inferSelect;
export type SupportItem = typeof supportItem.$inferSelect;
export type SupportItemRates = typeof supportItemRates.$inferSelect;
export type InvoiceStatus = (typeof invoiceStatus.enumValues)[number];
export type RateType = (typeof rateType.enumValues)[number];
export type ActivityTransportType =
	(typeof activityTransportType.enumValues)[number];
