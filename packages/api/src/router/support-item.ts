import {
	activity,
	client,
	invoice,
	supportItem as supportItemTable,
	supportItemRates,
	toDecimal
} from "@melvin/db";
import { ORPCError } from "@orpc/server";
import { and, asc, eq, isNotNull, ne } from "drizzle-orm";
import { amendFirst, paginate } from "../owned";
import { authed } from "../orpc";
import { containsInsensitive } from "../sql";
import { DEFAULT_LIST_LIMIT } from "./router.constants";

const defaultSupportItemColumns = {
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
} as const;

type Rates = {
	weekdayRate?: number;
	weeknightRate?: number;
	saturdayRate?: number;
	sundayRate?: number;
};

const toDecimalRates = <T extends Rates>(rates: T) => ({
	...rates,
	weekdayRate: toDecimal(rates.weekdayRate),
	weeknightRate: toDecimal(rates.weeknightRate),
	saturdayRate: toDecimal(rates.saturdayRate),
	sundayRate: toDecimal(rates.sundayRate)
});

export const supportItemRouter = {
	list: authed.supportItem.list.handler(async ({ context: ctx, input }) => {
		const limit = input.limit ?? DEFAULT_LIST_LIMIT;
		const { cursor, description, isGroup } = input;

		const { items: supportItems, nextCursor } = await paginate({
			db: ctx.db,
			table: supportItemTable,
			orderBy: [{ column: supportItemTable.createdAt, direction: "desc" }],
			limit,
			cursor,
			query: (page) =>
				ctx.owned.supportItem.findMany({
					columns: defaultSupportItemColumns,
					where: and(
						description
							? containsInsensitive(supportItemTable.description, description)
							: undefined,
						isGroup === undefined
							? undefined
							: eq(supportItemTable.isGroup, isGroup),
						page.where
					),
					orderBy: page.orderBy,
					limit: page.limit
				})
		});

		return {
			supportItems,
			nextCursor
		};
	}),
	byId: authed.supportItem.byId.handler(async ({ context: ctx, input }) => {
		const supportItem = await ctx.owned.supportItem.findFirst({
			columns: defaultSupportItemColumns,
			where: eq(supportItemTable.id, input.id)
		});

		if (!supportItem) {
			throw new ORPCError("NOT_FOUND");
		}

		return supportItem;
	}),
	create: authed.supportItem.create.handler(async ({ context: ctx, input }) => {
		const [supportItem] = await ctx.db
			.insert(supportItemTable)
			.values({
				...input.supportItem,
				weekdayRate: toDecimal(input.supportItem.weekdayRate),
				weeknightRate: toDecimal(input.supportItem.weeknightRate),
				saturdayRate: toDecimal(input.supportItem.saturdayRate),
				sundayRate: toDecimal(input.supportItem.sundayRate),
				ownerId: ctx.session.user.id
			})
			.returning();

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

			const [customRates] = await ctx.db
				.insert(supportItemRates)
				.values({
					...toDecimalRates(input.supportItemRates),
					ownerId: ctx.session.user.id
				})
				.returning();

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
				where: eq(supportItemRates.clientId, input.id),
				with: {
					supportItem: {
						columns: {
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

			return ctx.db
				.select({
					id: supportItemRates.id,
					weekdayRate: supportItemRates.weekdayRate,
					weeknightRate: supportItemRates.weeknightRate,
					saturdayRate: supportItemRates.saturdayRate,
					sundayRate: supportItemRates.sundayRate,
					client: { id: client.id, name: client.name }
				})
				.from(supportItemRates)
				.innerJoin(client, eq(supportItemRates.clientId, client.id))
				.where(
					ctx.owned.supportItemRates.where(
						eq(supportItemRates.supportItemId, input.id),
						isNotNull(supportItemRates.clientId)
					)
				)
				.orderBy(asc(client.name));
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

			const [customRate] = await ctx.db
				.update(supportItemRates)
				.set(toDecimalRates(input.supportItemRates))
				.where(eq(supportItemRates.id, input.id))
				.returning();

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

			const [customRate] = await ctx.db
				.delete(supportItemRates)
				.where(eq(supportItemRates.id, input.id))
				.returning();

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

		const [supportItem] = await ctx.db
			.update(supportItemTable)
			.set({
				...input.supportItem,
				weekdayRate: toDecimal(input.supportItem.weekdayRate),
				weeknightRate: toDecimal(input.supportItem.weeknightRate),
				saturdayRate: toDecimal(input.supportItem.saturdayRate),
				sundayRate: toDecimal(input.supportItem.sundayRate)
			})
			.where(eq(supportItemTable.id, input.supportItem.id))
			.returning();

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
		const [lockedActivity] = await ctx.db
			.select({ invoiceNo: invoice.invoiceNo })
			.from(activity)
			.innerJoin(invoice, eq(activity.invoiceId, invoice.id))
			.where(
				and(eq(activity.supportItemId, input.id), ne(invoice.status, "CREATED"))
			)
			.limit(1);
		if (lockedActivity) {
			amendFirst(lockedActivity.invoiceNo);
		}

		const [deleted] = await ctx.db
			.delete(supportItemTable)
			.where(eq(supportItemTable.id, input.id))
			.returning({ id: supportItemTable.id });

		if (!deleted) {
			throw new ORPCError("NOT_FOUND");
		}

		return "Deleted";
	})
};
