// @vitest-environment node
import {
	activity as activityTable,
	client as clientTable,
	db,
	invoiceVersion,
	supportItem as supportItemTable,
	user as userTable
} from "@melvin/db";
import { and, eq } from "drizzle-orm";
import generatePDF, { renderInvoiceVersionPdf } from "./pdf-generation";
import { extractPdfText } from "../testing/pdf-test-utils";
import { invoiceVersionContentSchema } from "@melvin/contract/invoice-version-schema";
import { beforeEach, expect, test } from "vitest";
import { callerFor, createTestUser, resetDb } from "../test/harness";

beforeEach(async () => {
	await resetDb();
});

async function setupSentInvoice(
	user: Awaited<ReturnType<typeof createTestUser>>
) {
	const caller = callerFor(user);

	const client = await caller.client.create({
		client: { name: "Jane Citizen", transitRatePerKm: "0.5" }
	});
	const [supportItem] = await db
		.insert(supportItemTable)
		.values({
			description: "Support",
			weekdayCode: "01_001_0125_6_1",
			weekdayRate: "100",
			ownerId: user.id
		})
		.returning();
	const activity = await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0,
			transitDistance: "15",
			transitDuration: "30"
		}
	});
	const invoice = await caller.invoice.create({
		invoice: {
			clientId: client.id,
			invoiceNo: "INV-STABLE",
			activityIds: [activity.id],
			activitiesToCreate: []
		}
	});

	await caller.invoice.send({ ids: [invoice.id] });

	return { caller, client, supportItem, activity, invoice };
}

test("clean render of a sent invoice is byte-stable across every upstream mutation (#437 Step 6)", async () => {
	const user = await createTestUser();
	const { supportItem, client, activity, invoice } =
		await setupSentInvoice(user);

	const before = await generatePDF(invoice.id, user.id);
	const textBefore = await extractPdfText(before.pdfString);
	expect(textBefore).toContain("$100.00/hr");

	await db
		.update(supportItemTable)
		.set({ weekdayRate: "999" })
		.where(eq(supportItemTable.id, supportItem.id));
	await db
		.update(clientTable)
		.set({ transitRatePerKm: "5" })
		.where(eq(clientTable.id, client.id));
	await db
		.update(userTable)
		.set({ transitRatePerKm: "5", bankName: "Mutated Bank", bsb: 999999 })
		.where(eq(userTable.id, user.id));
	await db
		.update(activityTable)
		.set({
			startTime: new Date("1970-01-01T05:00:00.000Z"),
			endTime: new Date("1970-01-01T09:00:00.000Z")
		})
		.where(eq(activityTable.id, activity.id));

	const after = await generatePDF(invoice.id, user.id);
	const textAfter = await extractPdfText(after.pdfString);

	expect(textAfter).toEqual(textBefore);
	expect(textAfter).not.toContain("999.00");
	expect(textAfter).not.toContain("Mutated Bank");
});

test("a draft invoice's clean-looking render carries the DRAFT watermark and reads live data", async () => {
	const user = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.client.create({ client: { name: "Jane" } });
	const [supportItem] = await db
		.insert(supportItemTable)
		.values({
			description: "Support",
			weekdayCode: "01_001_0125_6_1",
			weekdayRate: "50",
			ownerId: user.id
		})
		.returning();
	const activity = await caller.activity.add({
		activity: {
			clientId: client.id,
			supportItemId: supportItem.id,
			date: new Date("2024-01-01"),
			startTime: "09:00",
			endTime: "10:00",
			itemDistance: 0
		}
	});
	const invoice = await caller.invoice.create({
		invoice: {
			clientId: client.id,
			invoiceNo: "INV-DRAFT",
			activityIds: [activity.id],
			activitiesToCreate: []
		}
	});

	const { pdfString, fileName } = await generatePDF(invoice.id, user.id);
	const text = await extractPdfText(pdfString);

	expect(fileName).toBe("INV-DRAFT.pdf");
	expect(text).toContain("DRAFT");
	expect(text).toContain("$50.00/hr");

	await db
		.update(supportItemTable)
		.set({ weekdayRate: "75" })
		.where(eq(supportItemTable.id, supportItem.id));

	const { pdfString: pdfStringAfter } = await generatePDF(invoice.id, user.id);
	const textAfter = await extractPdfText(pdfStringAfter);

	// A draft has no frozen content — it's expected to reflect live data.
	expect(textAfter).toContain("$75.00/hr");
});

test("amend then re-send renders the v2 supersedes line and INV-1a filename", async () => {
	const user = await createTestUser();
	const { caller, invoice } = await setupSentInvoice(user);

	await caller.invoice.amend({ id: invoice.id });
	await caller.invoice.send({ ids: [invoice.id] });

	const { pdfString, fileName } = await generatePDF(invoice.id, user.id);
	const text = await extractPdfText(pdfString);

	expect(fileName).toBe("INV-STABLEa.pdf");
	expect(text).toContain("This invoice amends and supersedes INV-STABLE");

	const v1 = await generatePDF(invoice.id, user.id, { versionNumber: 1 });
	expect(v1.fileName).toBe("INV-STABLE.pdf");
	const v1Text = await extractPdfText(v1.pdfString);
	expect(v1Text).not.toContain("supersedes");
});

test("renderInvoiceVersionPdf parses stored content through the Zod schema", async () => {
	const user = await createTestUser();
	const { invoice } = await setupSentInvoice(user);

	const [version] = await db
		.select()
		.from(invoiceVersion)
		.where(
			and(
				eq(invoiceVersion.invoiceId, invoice.id),
				eq(invoiceVersion.versionNumber, 1)
			)
		);
	const content = invoiceVersionContentSchema.parse(version.content);

	const { pdfString, fileName } = renderInvoiceVersionPdf(content);

	expect(fileName).toBe("INV-STABLE.pdf");
	expect(pdfString.length).toBeGreaterThan(0);
});

test("requesting a version number that doesn't exist returns no PDF", async () => {
	const user = await createTestUser();
	const { invoice } = await setupSentInvoice(user);

	const result = await generatePDF(invoice.id, user.id, { versionNumber: 7 });

	expect(result.fileName).toBeNull();
	expect(result.pdfString).toBe("");
});

test("returns an empty result when ownerId doesn't match the invoice", async () => {
	const user = await createTestUser();
	const other = await createTestUser();
	const { invoice } = await setupSentInvoice(user);

	const { pdfString, fileName } = await generatePDF(invoice.id, other.id);

	expect(pdfString).toEqual("");
	expect(fileName).toBeNull();
});

test("returns an empty result for another owner's draft invoice", async () => {
	const user = await createTestUser();
	const other = await createTestUser();
	const caller = callerFor(user);

	const client = await caller.client.create({ client: { name: "Jane" } });
	const invoice = await caller.invoice.create({
		invoice: {
			clientId: client.id,
			invoiceNo: "INV-OTHER",
			activityIds: [],
			activitiesToCreate: []
		}
	});

	const { pdfString, fileName } = await generatePDF(invoice.id, other.id);

	expect(pdfString).toEqual("");
	expect(fileName).toBeNull();
});
