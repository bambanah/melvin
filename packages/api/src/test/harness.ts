import { createRouterClient } from "@orpc/server";
import { router } from "../router";
import type { User } from "../../generated/prisma/client";
import prisma from "../prisma";

let userCounter = 0;

export async function createTestUser(name = "Test User"): Promise<User> {
	userCounter += 1;

	return prisma.user.create({
		data: {
			name,
			email: `test-user-${Date.now()}-${userCounter}@example.com`
		}
	});
}

export function callerFor(user: User) {
	return createRouterClient(router, {
		context: {
			prisma,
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
	"Invoice",
	"Client",
	"Session",
	"Account",
	"Verification",
	"User"
];

export async function resetDb(): Promise<void> {
	await prisma.$executeRawUnsafe(
		`TRUNCATE TABLE ${APP_TABLES.map((table) => `"${table}"`).join(", ")} RESTART IDENTITY CASCADE`
	);
}
