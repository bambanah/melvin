import "dotenv/config";
import { db, invoice, invoiceVersion, user } from "@melvin/db";
import { eq, inArray } from "drizzle-orm";
import { FullConfig, chromium } from "@playwright/test";
import { createSignInableUser, signIn, testUser } from "../test-utils";

/**
 * `InvoiceVersion.invoiceId` is `onDelete: Restrict` (docs/adr/0004) — a
 * user with any sent invoice can't cascade-delete, so wipe versions first.
 */
async function deleteTestUserAndData(email: string) {
	const invoices = await db
		.select({ id: invoice.id })
		.from(invoice)
		.innerJoin(user, eq(invoice.ownerId, user.id))
		.where(eq(user.email, email));

	if (invoices.length > 0) {
		await db.delete(invoiceVersion).where(
			inArray(
				invoiceVersion.invoiceId,
				invoices.map((invoice) => invoice.id)
			)
		);
	}

	await db.delete(user).where(eq(user.email, email));
}

async function globalSetup(config: FullConfig) {
	const { baseURL, storageState } = config.projects[0].use;

	await deleteTestUserAndData(testUser.email);
	await createSignInableUser(testUser);

	const browser = await chromium.launch();
	const page = await browser.newPage();

	await signIn(page, testUser.email, baseURL!);

	await page.context().storageState({ path: storageState as string });

	await browser.close();

	const globalTeardown = async () => {
		await deleteTestUserAndData(testUser.email);
	};

	return globalTeardown;
}

export default globalSetup;
