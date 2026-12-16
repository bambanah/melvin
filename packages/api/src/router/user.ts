import {
	activity,
	client,
	invoice,
	invoiceVersion,
	supportItem,
	toDecimal,
	user as userTable
} from "@melvin/db";
import { ORPCError } from "@orpc/server";
import { eq, inArray } from "drizzle-orm";
import { placeholderName } from "../placeholder-name";
import { authed } from "../orpc";

const defaultUserColumns = {
	id: true,
	name: true,
	email: true,
	abn: true,
	bankName: true,
	bankNumber: true,
	bsb: true,
	defaultSupportItemId: true,
	defaultGroupSupportItemId: true,
	transitRatePerKm: true
} as const;

const toBigInt = (value: number | undefined) =>
	value === undefined ? undefined : BigInt(value);

export const userRouter = {
	fetch: authed.user.fetch.handler(async ({ context: ctx }) => {
		const user = await ctx.db.query.user.findFirst({
			where: eq(userTable.id, ctx.session.user.id),
			columns: defaultUserColumns
		});

		if (user) return user;
		else throw new ORPCError("NOT_FOUND");
	}),
	getBankDetails: authed.user.getBankDetails.handler(
		async ({ context: ctx }) => {
			const user = await ctx.db.query.user.findFirst({
				where: eq(userTable.id, ctx.session.user.id),
				columns: {
					name: true,
					abn: true,
					bankNumber: true,
					bankName: true,
					bsb: true
				}
			});

			if (user) return user;

			throw new ORPCError("NOT_FOUND");
		}
	),
	update: authed.user.update.handler(async ({ context: ctx, input }) => {
		const [user] = await ctx.db
			.update(userTable)
			.set({
				...input.user,
				abn: toBigInt(input.user.abn),
				bankNumber: toBigInt(input.user.bankNumber),
				transitRatePerKm: toDecimal(input.user.transitRatePerKm)
			})
			.where(eq(userTable.id, ctx.session.user.id))
			.returning();

		if (!user) {
			throw new ORPCError("NOT_FOUND");
		}

		return { user: user };
	}),
	reset: authed.user.reset.handler(async ({ context: ctx }) => {
		const userId = ctx.session.user.id;

		if (!userId) {
			throw new ORPCError("NOT_FOUND", {
				message: "Can't find a signed in user"
			});
		}

		// A reset is a deliberate, confirmed "remove all my data" action, so it
		// is the sanctioned exception to ADR-0004's InvoiceVersion onDelete:
		// Restrict (which exists to block *accidental* cascade deletes). Delete
		// the frozen versions explicitly first, otherwise the client cascade
		// into Invoice would hit the Restrict and roll the whole wipe back.
		// The sequence runs in a transaction so a mid-way failure can't leave
		// financial records half-destroyed.
		await ctx.db.transaction(async (tx) => {
			await tx
				.delete(invoiceVersion)
				.where(
					inArray(
						invoiceVersion.invoiceId,
						tx
							.select({ id: invoice.id })
							.from(invoice)
							.where(eq(invoice.ownerId, userId))
					)
				);

			// Deleting client will cascade delete invoices and activities
			await tx.delete(client).where(eq(client.ownerId, userId));

			// In case there are any orphaned invoices or activities, delete those too
			await tx.delete(invoice).where(eq(invoice.ownerId, userId));

			await tx.delete(activity).where(eq(activity.ownerId, userId));

			await tx.delete(supportItem).where(eq(supportItem.ownerId, userId));

			const [updated] = await tx
				.update(userTable)
				.set({
					abn: null,
					name: placeholderName(ctx.session.user.email),
					bankName: null,
					bankNumber: null,
					bsb: null
				})
				.where(eq(userTable.id, userId))
				.returning({ id: userTable.id });

			if (!updated) {
				throw new ORPCError("NOT_FOUND");
			}
		});
	})
};
