import "../load-env";
import {
	account,
	activity,
	client as clientTable,
	db,
	invoice as invoiceTable,
	invoiceStatus,
	supportItem as supportItemTable,
	toDecimal,
	user as userTable
} from "@melvin/db";
import { hashPassword } from "better-auth/crypto";
import { asc, count, eq } from "drizzle-orm";
import { randomClient } from "../src/testing/random/random-client";
import { randomInvoice } from "../src/testing/random/random-invoice";
import { parseUtcTime, utcDate } from "@melvin/domain/date-utils";
import { placeholderName } from "../src/placeholder-name";

/** Local dev only - there is nothing to protect in a seeded database. */
const SEED_PASSWORD = "password";

async function main() {
	const seedEmail = process.env.SEED_EMAIL;

	if (!seedEmail) {
		console.error(
			'\nUnable to seed database. Please provide an email to use for seeding with the "SEED_EMAIL" environment variable.'
		);
		return;
	}

	await db.delete(userTable).where(eq(userTable.email, seedEmail));
	const [user] = await db
		.insert(userTable)
		.values({
			email: seedEmail,
			name: placeholderName(seedEmail),
			// `requireEmailVerification` would otherwise reject the sign-in.
			emailVerified: true
		})
		.returning();

	await db.insert(account).values({
		userId: user.id,
		// better-auth keys password accounts by provider "credential", with
		// the user's own id as the account id.
		providerId: "credential",
		accountId: user.id,
		password: await hashPassword(SEED_PASSWORD)
	});

	const clientsToCreate = 2;
	for (let i = 0; i < clientsToCreate; i++) {
		await db
			.insert(clientTable)
			.values({ ...randomClient(), ownerId: user.id });
	}

	const [supportItem] = await db
		.insert(supportItemTable)
		.values({
			ownerId: user.id,
			description: "Access Community Social and Rec Activ - Standard",
			weekdayCode: "04_104_0125_6_1",
			weekdayRate: "67.56",
			weeknightCode: "04_103_0125_6_1",
			weeknightRate: "74.44",
			saturdayCode: "04_105_0125_6_1",
			saturdayRate: "95.07",
			sundayCode: "04_106_0125_6_1",
			sundayRate: "122.59"
		})
		.returning();

	const invoicesToCreate = 10;
	for (let i = 0; i < invoicesToCreate; i++) {
		const [{ clientCount }] = await db
			.select({ clientCount: count() })
			.from(clientTable);
		const [client] = await db
			.select()
			.from(clientTable)
			.orderBy(asc(clientTable.createdAt))
			.limit(1)
			.offset(Math.floor(Math.random() * clientCount));
		if (!client) continue;

		const invoice = randomInvoice({
			supportItemId: supportItem.id,
			ownerId: user.id,
			clientId: client.id
		});
		const invoiceStatuses = invoiceStatus.enumValues;

		await db.transaction(async (tx) => {
			const [created] = await tx
				.insert(invoiceTable)
				.values({
					invoiceNo: invoice.invoiceNo,
					billTo: invoice.billTo,
					ownerId: user.id,
					date: new Date(),
					clientId: client.id,
					status:
						invoiceStatuses[Math.floor(Math.random() * invoiceStatuses.length)]
				})
				.returning({ id: invoiceTable.id });

			await tx.insert(activity).values(
				invoice.activities.map((a) => ({
					...a,
					invoiceId: created.id,
					date: utcDate(a.date),
					startTime: parseUtcTime(a.startTime),
					endTime: parseUtcTime(a.endTime),
					transitDistance: toDecimal(a.transitDistance),
					transitDuration: toDecimal(a.transitDuration)
				}))
			);
		});
	}
}

main()
	.catch((error) => {
		console.error(error);
	})
	.finally(async () => {
		await db.$client.end();
	});
