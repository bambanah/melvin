import {
	client as clientTable,
	invoice,
	invoiceVersion,
	toDecimal
} from "@melvin/db";
import { getNextInvoiceNo } from "@melvin/domain/invoice-utils";
import { ORPCError } from "@orpc/server";
import { and, desc, eq, exists } from "drizzle-orm";
import { paginate } from "../owned";
import { authed } from "../orpc";
import { DEFAULT_LIST_LIMIT } from "./router.constants";

const defaultClientColumns = {
	id: true,
	name: true,
	number: true,
	billTo: true,
	invoiceNumberPrefix: true,
	active: true
} as const;

const parseDecimal = (value: string | undefined) =>
	value ? toDecimal(parseFloat(value)) : undefined;

export const clientRouter = {
	list: authed.client.list.handler(async ({ context: ctx, input }) => {
		const limit = input.limit ?? DEFAULT_LIST_LIMIT;
		const { cursor, includeInactive } = input;

		const { items: clients, nextCursor } = await paginate({
			db: ctx.db,
			table: clientTable,
			orderBy: [{ column: clientTable.createdAt, direction: "desc" }],
			limit,
			cursor,
			query: (page) =>
				ctx.owned.client.findMany({
					columns: defaultClientColumns,
					with: {
						invoices: {
							columns: {
								id: true,
								invoiceNo: true,
								billTo: true,
								date: true
							},
							orderBy: desc(invoice.createdAt),
							limit: 1
						}
					},
					where: and(
						includeInactive ? undefined : eq(clientTable.active, true),
						page.where
					),
					orderBy: page.orderBy,
					limit: page.limit
				})
		});

		return {
			clients,
			nextCursor
		};
	}),
	byId: authed.client.byId.handler(async ({ context: ctx, input }) => {
		const client = await ctx.owned.client.findFirst({
			columns: {
				...defaultClientColumns,
				distanceToClient: true,
				travelTimeToClient: true,
				transitRatePerKm: true,
				invoiceEmail: true
			},
			with: {
				invoices: { columns: { invoiceNo: true, billTo: true } },
				regularTime: {
					columns: { startTime: true, endTime: true, claimsTravel: true },
					with: { supportItem: { columns: { id: true, description: true } } }
				}
			},
			where: eq(clientTable.id, input.id)
		});

		if (client) return client;
		else throw new ORPCError("NOT_FOUND");
	}),
	getBillTo: authed.client.getBillTo.handler(
		async ({ context: ctx, input }) => {
			const client = await ctx.owned.client.findFirst({
				columns: { billTo: true },
				where: eq(clientTable.id, input.id)
			});

			if (!client) {
				throw new ORPCError("NOT_FOUND");
			}

			return client.billTo;
		}
	),
	getNextInvoiceNo: authed.client.getNextInvoiceNo.handler(
		async ({ context: ctx, input }) => {
			const client = await ctx.owned.client.findFirst({
				columns: { invoiceNumberPrefix: true },
				with: {
					invoices: {
						columns: { invoiceNo: true },
						orderBy: desc(invoice.createdAt),
						limit: 20
					}
				},
				where: eq(clientTable.id, input.id)
			});

			if (!client) {
				throw new ORPCError("NOT_FOUND");
			}

			const { nextInvoiceNo, latestInvoiceNo } = getNextInvoiceNo(
				client.invoices.map((i) => i.invoiceNo),
				client.invoiceNumberPrefix
			);

			return { nextInvoiceNo, latestInvoiceNo };
		}
	),
	latestInvoice: authed.client.latestInvoice.handler(
		async ({ context: ctx, input }) => {
			const latest = await ctx.owned.invoice.findFirst({
				columns: { id: true },
				where: eq(invoice.clientId, input.clientId),
				orderBy: desc(invoice.createdAt)
			});

			return { id: latest?.id };
		}
	),
	create: authed.client.create.handler(async ({ context: ctx, input }) => {
		const [client] = await ctx.db
			.insert(clientTable)
			.values({
				...input.client,
				distanceToClient: parseDecimal(input.client.distanceToClient),
				travelTimeToClient: parseDecimal(input.client.travelTimeToClient),
				transitRatePerKm: parseDecimal(input.client.transitRatePerKm),
				ownerId: ctx.session.user.id
			})
			.returning();

		return client;
	}),
	update: authed.client.update.handler(async ({ context: ctx, input }) => {
		await ctx.owned.client.assert(input.id);

		const [client] = await ctx.db
			.update(clientTable)
			.set({
				...input.client,
				distanceToClient: parseDecimal(input.client.distanceToClient),
				travelTimeToClient: parseDecimal(input.client.travelTimeToClient),
				transitRatePerKm: parseDecimal(input.client.transitRatePerKm)
			})
			.where(eq(clientTable.id, input.id))
			.returning();

		if (!client) {
			throw new ORPCError("NOT_FOUND");
		}

		return { client };
	}),
	delete: authed.client.delete.handler(async ({ context: ctx, input }) => {
		await ctx.owned.client.assert(input.id);

		const [versionedInvoice] = await ctx.db
			.select({ id: invoice.id })
			.from(invoice)
			.where(
				and(
					eq(invoice.clientId, input.id),
					exists(
						ctx.db
							.select({ id: invoiceVersion.id })
							.from(invoiceVersion)
							.where(eq(invoiceVersion.invoiceId, invoice.id))
					)
				)
			)
			.limit(1);
		if (versionedInvoice) {
			throw new ORPCError("CONFLICT", {
				message:
					"Client has sent invoices and can't be deleted — deactivate instead"
			});
		}

		const [deleted] = await ctx.db
			.delete(clientTable)
			.where(eq(clientTable.id, input.id))
			.returning({ id: clientTable.id });

		if (!deleted) {
			throw new ORPCError("NOT_FOUND");
		}

		return {};
	})
};
