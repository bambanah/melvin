import { relations } from "drizzle-orm";
import {
	account,
	activity,
	activityTransportItem,
	client,
	interClientLeg,
	invoice,
	invoiceVersion,
	regularTime,
	session,
	supportItem,
	supportItemRates,
	trip,
	user,
	workSession,
	workSessionParticipant,
	workSessionTransportItem
} from "./schema";

export const accountRelations = relations(account, ({ one }) => ({
	user: one(user, { fields: [account.userId], references: [user.id] })
}));

export const sessionRelations = relations(session, ({ one }) => ({
	user: one(user, { fields: [session.userId], references: [user.id] })
}));

export const userRelations = relations(user, ({ one, many }) => ({
	defaultSupportItem: one(supportItem, {
		relationName: "defaultSupportItem",
		fields: [user.defaultSupportItemId],
		references: [supportItem.id]
	}),
	defaultGroupSupportItem: one(supportItem, {
		relationName: "defaultGroupSupportItem",
		fields: [user.defaultGroupSupportItemId],
		references: [supportItem.id]
	}),
	accounts: many(account),
	sessions: many(session),
	clients: many(client),
	invoices: many(invoice),
	supportItems: many(supportItem, { relationName: "supportItemOwner" }),
	activities: many(activity),
	supportItemRates: many(supportItemRates),
	trips: many(trip),
	workSessions: many(workSession)
}));

export const clientRelations = relations(client, ({ one, many }) => ({
	owner: one(user, { fields: [client.ownerId], references: [user.id] }),
	invoices: many(invoice),
	activities: many(activity),
	supportItemRates: many(supportItemRates),
	workSessions: many(workSessionParticipant),
	regularTime: one(regularTime)
}));

export const regularTimeRelations = relations(regularTime, ({ one }) => ({
	client: one(client, {
		fields: [regularTime.clientId],
		references: [client.id]
	}),
	supportItem: one(supportItem, {
		fields: [regularTime.supportItemId],
		references: [supportItem.id]
	})
}));

export const invoiceRelations = relations(invoice, ({ one, many }) => ({
	client: one(client, { fields: [invoice.clientId], references: [client.id] }),
	owner: one(user, { fields: [invoice.ownerId], references: [user.id] }),
	activities: many(activity),
	versions: many(invoiceVersion)
}));

export const invoiceVersionRelations = relations(invoiceVersion, ({ one }) => ({
	invoice: one(invoice, {
		fields: [invoiceVersion.invoiceId],
		references: [invoice.id]
	})
}));

export const activityRelations = relations(activity, ({ one, many }) => ({
	owner: one(user, { fields: [activity.ownerId], references: [user.id] }),
	client: one(client, {
		fields: [activity.clientId],
		references: [client.id]
	}),
	supportItem: one(supportItem, {
		fields: [activity.supportItemId],
		references: [supportItem.id]
	}),
	invoice: one(invoice, {
		fields: [activity.invoiceId],
		references: [invoice.id]
	}),
	trip: one(trip, { fields: [activity.tripId], references: [trip.id] }),
	transportItems: many(activityTransportItem)
}));

export const tripRelations = relations(trip, ({ one, many }) => ({
	owner: one(user, { fields: [trip.ownerId], references: [user.id] }),
	activities: many(activity),
	interClientLegs: many(interClientLeg)
}));

export const interClientLegRelations = relations(interClientLeg, ({ one }) => ({
	trip: one(trip, { fields: [interClientLeg.tripId], references: [trip.id] })
}));

export const supportItemRelations = relations(supportItem, ({ one, many }) => ({
	owner: one(user, {
		relationName: "supportItemOwner",
		fields: [supportItem.ownerId],
		references: [user.id]
	}),
	activities: many(activity),
	supportItemRates: many(supportItemRates),
	defaultForUsers: many(user, { relationName: "defaultSupportItem" }),
	defaultGroupForUsers: many(user, { relationName: "defaultGroupSupportItem" }),
	regularTimes: many(regularTime)
}));

export const supportItemRatesRelations = relations(
	supportItemRates,
	({ one }) => ({
		owner: one(user, {
			fields: [supportItemRates.ownerId],
			references: [user.id]
		}),
		supportItem: one(supportItem, {
			fields: [supportItemRates.supportItemId],
			references: [supportItem.id]
		}),
		client: one(client, {
			fields: [supportItemRates.clientId],
			references: [client.id]
		})
	})
);

export const workSessionRelations = relations(workSession, ({ one, many }) => ({
	owner: one(user, { fields: [workSession.ownerId], references: [user.id] }),
	participants: many(workSessionParticipant),
	transportItems: many(workSessionTransportItem)
}));

export const workSessionParticipantRelations = relations(
	workSessionParticipant,
	({ one }) => ({
		workSession: one(workSession, {
			fields: [workSessionParticipant.workSessionId],
			references: [workSession.id]
		}),
		client: one(client, {
			fields: [workSessionParticipant.clientId],
			references: [client.id]
		})
	})
);

export const workSessionTransportItemRelations = relations(
	workSessionTransportItem,
	({ one }) => ({
		workSession: one(workSession, {
			fields: [workSessionTransportItem.workSessionId],
			references: [workSession.id]
		})
	})
);

export const activityTransportItemRelations = relations(
	activityTransportItem,
	({ one }) => ({
		activity: one(activity, {
			fields: [activityTransportItem.activityId],
			references: [activity.id]
		})
	})
);
