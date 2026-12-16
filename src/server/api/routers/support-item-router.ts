import { byDayRate } from "@/lib/day-period";
import { baseListQueryInput } from "@/lib/trpc";
import { optionalRate } from "@/schema/fields";
import {
	hasABillableCustomRate,
	NO_CUSTOM_RATE,
	supportItemRatesFields
} from "@/schema/support-item-rates-schema";
import { supportItemSchema } from "@/schema/support-item-schema";
import { paginate } from "@/server/api/owned";
import { authedProcedure, router } from "@/server/api/trpc";
import { Prisma, type PrismaClient } from "@/generated/client";
import { TRPCError, inferRouterOutputs } from "@trpc/server";
import { z } from "zod";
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

interface SupportItemUsage {
	activities: number;
	regularTimes: number;
	customRates: number;
	isAccountDefault: boolean;
}

const countUsage = async (
	prisma: PrismaClient,
	userId: string,
	supportItemId: string
): Promise<SupportItemUsage> => {
	const where = { supportItemId };
	const [activities, regularTimes, customRates, defaults] = await Promise.all([
		prisma.activity.count({ where }),
		prisma.regularTime.count({ where }),
		prisma.supportItemRates.count({
			where: { supportItemId, clientId: { not: null } }
		}),
		prisma.user.count({
			where: {
				id: userId,
				OR: [
					{ defaultSupportItemId: supportItemId },
					{ defaultGroupSupportItemId: supportItemId }
				]
			}
		})
	]);
	return {
		activities,
		regularTimes,
		customRates,
		isAccountDefault: defaults > 0
	};
};

const countOf = (count: number, singular: string, plural: string) =>
	`${count} ${count === 1 ? singular : plural}`;
const activitiesPhrase = (count: number) =>
	countOf(count, "Activity", "Activities");
const clientsPhrase = (count: number) => countOf(count, "Client", "Clients");

const describeUsage = (usage: SupportItemUsage) => {
	if (usage.activities > 0) return activitiesPhrase(usage.activities);
	if (usage.regularTimes > 0)
		return `the Regular Time for ${clientsPhrase(usage.regularTimes)}`;
	if (usage.customRates > 0)
		return `Custom Rates for ${clientsPhrase(usage.customRates)}`;
	if (usage.isAccountDefault) return "your account as a default";
	return undefined;
};

const rateOrNullToClear = optionalRate.nullable();

export const supportItemRouter = router({
	list: authedProcedure
		.input(
			baseListQueryInput.extend({
				description: z.string().optional(),
				isGroup: z.boolean().optional()
			})
		)
		.query(async ({ ctx, input }) => {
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
						orderBy: [{ description: "asc" }, { id: "asc" }]
					})
			});

			return {
				supportItems,
				nextCursor
			};
		}),
	byId: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ ctx, input }) => {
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
				throw new TRPCError({ code: "NOT_FOUND" });
			}

			return {
				...supportItem,
				usedBy: describeUsage(
					await countUsage(ctx.prisma, ctx.session.user.id, input.id)
				)
			};
		}),
	create: authedProcedure
		.input(
			z.object({
				supportItem: supportItemSchema
			})
		)
		.mutation(async ({ ctx, input }) => {
			const supportItem = await ctx.prisma.supportItem.create({
				data: {
					...input.supportItem,
					ownerId: ctx.session.user.id
				}
			});

			if (!supportItem) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Couldn't create support item"
				});
			}

			return supportItem;
		}),
	addCustomRates: authedProcedure
		.input(
			z.object({
				supportItemRates: supportItemRatesFields
					.extend({ clientId: z.string().optional() })
					.refine(hasABillableCustomRate, NO_CUSTOM_RATE)
			})
		)
		.mutation(async ({ ctx, input }) => {
			await ctx.owned.supportItem.assert(input.supportItemRates.supportItemId);
			if (input.supportItemRates.clientId) {
				await ctx.owned.client.assert(input.supportItemRates.clientId);

				const existing = await ctx.prisma.supportItemRates.findFirst({
					where: {
						clientId: input.supportItemRates.clientId,
						supportItemId: input.supportItemRates.supportItemId
					},
					select: { supportItem: { select: { description: true } } }
				});
				if (existing) {
					throw new TRPCError({
						code: "CONFLICT",
						message: `${existing.supportItem.description} already has custom rates for this client - edit them instead`
					});
				}
			}

			const customRates = await ctx.prisma.supportItemRates.create({
				data: {
					...input.supportItemRates,
					ownerId: ctx.session.user.id
				}
			});

			if (!customRates) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Couldn't create custom support item rates"
				});
			}

			return customRates;
		}),
	getCustomRatesForClient: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ ctx, input }) => {
			const customRates = await ctx.owned.supportItemRates.findMany({
				where: {
					clientId: input.id
				},
				include: {
					supportItem: {
						select: {
							description: true,
							weekdayCode: true,
							weeknightCode: true,
							saturdayCode: true,
							sundayCode: true
						}
					}
				}
			});

			if (!customRates) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Couldn't find custom support item rates"
				});
			}

			return customRates;
		}),
	getCustomRatesForItem: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ ctx, input }) => {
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
		}),
	updateCustomRate: authedProcedure
		.input(
			z.object({
				id: z.string(),
				supportItemRates: supportItemRatesFields
					.partial()
					.extend(byDayRate(() => rateOrNullToClear))
			})
		)
		.mutation(async ({ ctx, input }) => {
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
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Couldn't update custom support item rate"
				});
			}

			return customRate;
		}),
	deleteCustomRate: authedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }) => {
			await ctx.owned.supportItemRates.assert(input.id);

			const customRate = await ctx.prisma.supportItemRates.delete({
				where: {
					id: input.id
				}
			});

			if (!customRate) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Couldn't delete custom support item rate"
				});
			}

			return customRate;
		}),
	update: authedProcedure
		.input(
			z.object({
				supportItem: supportItemSchema.extend({ id: z.string() })
			})
		)
		.mutation(async ({ ctx, input }) => {
			await ctx.owned.supportItem.assert(input.supportItem.id);

			const current = await ctx.prisma.supportItem.findUniqueOrThrow({
				where: { id: input.supportItem.id },
				select: { rateType: true, isGroup: true }
			});
			const kindChanges =
				input.supportItem.rateType !== current.rateType ||
				(input.supportItem.isGroup !== undefined &&
					input.supportItem.isGroup !== !!current.isGroup);
			if (kindChanges) {
				const usedBy = describeUsage(
					await countUsage(
						ctx.prisma,
						ctx.session.user.id,
						input.supportItem.id
					)
				);
				if (usedBy) {
					throw new TRPCError({
						code: "CONFLICT",
						message: `This Support Item is used by ${usedBy}, so its rate type and group setting can't change - create a new Support Item instead`
					});
				}
			}

			const supportItem = await ctx.prisma.supportItem.update({
				where: {
					id: input.supportItem.id
				},
				data: input.supportItem
			});

			if (!supportItem) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Couldn't update support item"
				});
			}

			return supportItem;
		}),
	delete: authedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }) => {
			await ctx.owned.supportItem.assert(input.id);

			// The schema cascade-deletes Activity rows on SupportItem delete —
			// without this guard that would silently eat a sent invoice's
			// frozen-in-spirit activities.
			const usage = await countUsage(ctx.prisma, ctx.session.user.id, input.id);
			if (usage.activities > 0) {
				throw new TRPCError({
					code: "CONFLICT",
					message: `This Support Item is used by ${activitiesPhrase(usage.activities)} and can't be deleted`
				});
			}
			if (usage.regularTimes > 0) {
				throw new TRPCError({
					code: "CONFLICT",
					message: `This Support Item is the Regular Time for ${clientsPhrase(usage.regularTimes)} and can't be deleted - change their Regular Time first`
				});
			}

			const supportItem = await ctx.prisma.supportItem.delete({
				where: {
					id: input.id
				}
			});

			if (!supportItem) {
				throw new TRPCError({ code: "NOT_FOUND" });
			}

			return "Deleted";
		})
});

export type SupportItemListOutput = inferRouterOutputs<
	typeof supportItemRouter
>["list"]["supportItems"][0];

export type SupportItemByIdOutput = inferRouterOutputs<
	typeof supportItemRouter
>["byId"];
