import { amendFirst, paginate } from "../owned";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";
import { Prisma } from "../../generated/prisma/client";
import { DEFAULT_LIST_LIMIT } from "./router.constants";

const defaultSupportItemSelect = {
	id: true,
	description: true,
	rateType: true,
	isGroup: true,
	weekdayCode: true,
	weekdayRate: true,
	weeknightCode: true,
	weeknightRate: true,
	saturdayCode: true,
	saturdayRate: true,
	sundayCode: true,
	sundayRate: true
} as const satisfies Prisma.SupportItemSelect;

export const supportItemRouter = {
	list: authed.supportItem.list.handler(async ({ context: ctx, input }) => {
		const limit = input.limit ?? DEFAULT_LIST_LIMIT;
		const { cursor, description, isGroup } = input;

		const { items: supportItems, nextCursor } = await paginate({
			limit,
			cursor,
			query: ({ take, cursor }) =>
				ctx.owned.supportItem.findMany({
					select: defaultSupportItemSelect,
					take,
					where: {
						description: description
							? {
									contains: description,
									mode: "insensitive"
								}
							: undefined,
						isGroup
					},
					cursor,
					orderBy: {
						createdAt: "desc"
					}
				})
		});

		return {
			supportItems,
			nextCursor
		};
	}),
	byId: authed.supportItem.byId.handler(async ({ context: ctx, input }) => {
		const supportItem = await ctx.owned.supportItem.findFirst({
			select: {
				...defaultSupportItemSelect,
				weeknightCode: true,
				weeknightRate: true,
				saturdayCode: true,
				saturdayRate: true,
				sundayCode: true,
				sundayRate: true
			},
			where: {
				id: input.id
			}
		});

		if (!supportItem) {
			throw new ORPCError("NOT_FOUND");
		}

		return supportItem;
	}),
	create: authed.supportItem.create.handler(async ({ context: ctx, input }) => {
		const supportItem = await ctx.prisma.supportItem.create({
			data: {
				...input.supportItem,
				ownerId: ctx.session.user.id
			}
		});

		if (!supportItem) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Couldn't create support item"
			});
		}

		return supportItem;
	}),
	addCustomRates: authed.supportItem.addCustomRates.handler(
		async ({ context: ctx, input }) => {
			await ctx.owned.supportItem.assert(input.supportItemRates.supportItemId);
			if (input.supportItemRates.clientId) {
				await ctx.owned.client.assert(input.supportItemRates.clientId);
			}

			const customRates = await ctx.prisma.supportItemRates.create({
				data: {
					...input.supportItemRates,
					ownerId: ctx.session.user.id
				}
			});

			if (!customRates) {
				throw new ORPCError("BAD_REQUEST", {
					message: "Couldn't create custom support item rates"
				});
			}

			return customRates;
		}
	),
	getCustomRatesForClient: authed.supportItem.getCustomRatesForClient.handler(
		async ({ context: ctx, input }) => {
			const customRates = await ctx.owned.supportItemRates.findMany({
				where: {
					clientId: input.id
				},
				include: {
					supportItem: {
						select: {
							description: true
						}
					}
				}
			});

			if (!customRates) {
				throw new ORPCError("NOT_FOUND", {
					message: "Couldn't find custom support item rates"
				});
			}

			return customRates;
		}
	),
	getCustomRatesForItem: authed.supportItem.getCustomRatesForItem.handler(
		async ({ context: ctx, input }) => {
			await ctx.owned.supportItem.assert(input.id);

			return ctx.owned.supportItemRates.findMany({
				where: {
					supportItemId: input.id,
					clientId: { not: null }
				},
				select: {
					id: true,
					weekdayRate: true,
					weeknightRate: true,
					saturdayRate: true,
					sundayRate: true,
					client: { select: { id: true, name: true } }
				},
				orderBy: { client: { name: "asc" } }
			});
		}
	),
	updateCustomRate: authed.supportItem.updateCustomRate.handler(
		async ({ context: ctx, input }) => {
			await ctx.owned.supportItemRates.assert(input.id);
			if (input.supportItemRates.supportItemId) {
				await ctx.owned.supportItem.assert(
					input.supportItemRates.supportItemId
				);
			}

			const customRate = await ctx.prisma.supportItemRates.update({
				where: {
					id: input.id
				},
				data: {
					...input.supportItemRates
				}
			});

			if (!customRate) {
				throw new ORPCError("NOT_FOUND", {
					message: "Couldn't update custom support item rate"
				});
			}

			return customRate;
		}
	),
	deleteCustomRate: authed.supportItem.deleteCustomRate.handler(
		async ({ context: ctx, input }) => {
			await ctx.owned.supportItemRates.assert(input.id);

			const customRate = await ctx.prisma.supportItemRates.delete({
				where: {
					id: input.id
				}
			});

			if (!customRate) {
				throw new ORPCError("NOT_FOUND", {
					message: "Couldn't delete custom support item rate"
				});
			}

			return customRate;
		}
	),
	update: authed.supportItem.update.handler(async ({ context: ctx, input }) => {
		await ctx.owned.supportItem.assert(input.supportItem.id);

		const supportItem = await ctx.prisma.supportItem.update({
			where: {
				id: input.supportItem.id
			},
			data: input.supportItem
		});

		if (!supportItem) {
			throw new ORPCError("BAD_REQUEST", {
				message: "Couldn't update support item"
			});
		}

		return supportItem;
	}),
	delete: authed.supportItem.delete.handler(async ({ context: ctx, input }) => {
		await ctx.owned.supportItem.assert(input.id);

		// The schema cascade-deletes Activity rows on SupportItem delete —
		// without this guard that would silently eat a sent invoice's
		// frozen-in-spirit activities.
		const lockedActivity = await ctx.prisma.activity.findFirst({
			where: {
				supportItemId: input.id,
				invoice: { status: { not: "CREATED" } }
			},
			select: { invoice: { select: { invoiceNo: true } } }
		});
		if (lockedActivity?.invoice) {
			amendFirst(lockedActivity.invoice.invoiceNo);
		}

		const supportItem = await ctx.prisma.supportItem.delete({
			where: {
				id: input.id
			}
		});

		if (!supportItem) {
			throw new ORPCError("NOT_FOUND");
		}

		return "Deleted";
	})
};
