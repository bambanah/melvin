import { db, user, type User } from "@melvin/db";
import { createRouterClient } from "@orpc/server";
import { sql } from "drizzle-orm";
import { router } from "../router";

let userCounter = 0;

export async function createTestUser(name = "Test User"): Promise<User> {
	userCounter += 1;

	const [created] = await db
		.insert(user)
		.values({
			name,
			email: `test-user-${Date.now()}-${userCounter}@example.com`
		})
		.returning();
	return created;
}

export function callerFor(user: User) {
	return createRouterClient(router, {
		context: {
			db,
			session: { user: { id: user.id, email: user.email } }
		}
	});
}

const APP_TABLES = [
	"WorkSessionTransportItem",
	"WorkSessionParticipant",
	"WorkSession",
	"RegularTime",
	"ActivityTransportItem",
	"InterClientLeg",
	"Activity",
	"Trip",
	"SupportItemRates",
	"SupportItem",
	"InvoiceVersion",
	"Invoice",
	"Client",
	"Session",
	"Account",
	"Verification",
	"User"
];

export async function resetDb(): Promise<void> {
	await db.execute(
		sql.raw(
			`TRUNCATE TABLE ${APP_TABLES.map((table) => `"${table}"`).join(", ")} RESTART IDENTITY CASCADE`
		)
	);
}
