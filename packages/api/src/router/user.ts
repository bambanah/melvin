import { placeholderName } from "../placeholder-name";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";
import { Prisma } from "../../generated/prisma/client";

const defaultUserSelect = {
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
} satisfies Prisma.UserSelect;

export const userRouter = {
	fetch: authed.user.fetch.handler(async ({ context: ctx }) => {
		const user = await ctx.prisma.user.findFirst({
			where: { id: ctx.session.user.id },
			select: { ...defaultUserSelect }
		});

		if (user) return user;
		else throw new ORPCError("NOT_FOUND");
	}),
	getBankDetails: authed.user.getBankDetails.handler(
		async ({ context: ctx }) => {
			const user = await ctx.prisma.user.findFirst({
				where: { id: ctx.session.user.id },
				select: {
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
		const user = await ctx.prisma.user.update({
			where: { id: ctx.session.user.id },
			data: { ...input.user }
		});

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
		await ctx.prisma.$transaction([
			ctx.prisma.invoiceVersion.deleteMany({
				where: { invoice: { ownerId: userId } }
			}),

			// Deleting client will cascade delete invoices and activities
			ctx.prisma.client.deleteMany({
				where: { ownerId: userId }
			}),

			// In case there are any orphaned invoices or activities, delete those too
			ctx.prisma.invoice.deleteMany({
				where: { ownerId: userId }
			}),

			ctx.prisma.activity.deleteMany({
				where: { ownerId: userId }
			}),

			ctx.prisma.supportItem.deleteMany({
				where: { ownerId: userId }
			}),

			ctx.prisma.user.update({
				where: { id: userId },
				data: {
					abn: null,
					name: placeholderName(ctx.session.user.email),
					bankName: null,
					bankNumber: null,
					bsb: null
				}
			})
		]);
	})
};
