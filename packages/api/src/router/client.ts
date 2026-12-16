import { getNextInvoiceNo } from "@melvin/domain/invoice-utils";
import { paginate } from "../owned";
import { ORPCError } from "@orpc/server";
import { authed } from "../orpc";
import { DEFAULT_LIST_LIMIT } from "./router.constants";

const defaultClientSelect = {
	id: true,
	name: true,
	number: true,
	billTo: true,
	invoiceNumberPrefix: true,
	active: true,
	invoices: {
		select: {
			invoiceNo: true,
			billTo: true
		}
	}
};

export const clientRouter = {
	list: authed.clients.list.handler(async ({ context: ctx, input }) => {
		const limit = input.limit ?? DEFAULT_LIST_LIMIT;
		const { cursor, includeInactive } = input;

		const { items: clients, nextCursor } = await paginate({
			limit,
			cursor,
			query: ({ take, cursor }) =>
				ctx.owned.client.findMany({
					take,
					select: {
						...defaultClientSelect,
						invoices: {
							take: 1,
							select: {
								id: true,
								invoiceNo: true,
								billTo: true,
								date: true
							},
							orderBy: {
								createdAt: "desc"
							}
						}
					},
					where: includeInactive ? undefined : { active: true },
					cursor,
					orderBy: {
						createdAt: "desc"
					}
				})
		});

		return {
			clients,
			nextCursor
		};
	}),
	byId: authed.clients.byId.handler(async ({ context: ctx, input }) => {
		const client = await ctx.owned.client.findFirst({
			select: {
				...defaultClientSelect,
				invoiceNumberPrefix: true,
				distanceToClient: true,
				travelTimeToClient: true,
				transitRatePerKm: true,
				invoiceEmail: true,
				regularTime: {
					select: {
						startTime: true,
						endTime: true,
						claimsTravel: true,
						supportItem: { select: { id: true, description: true } }
					}
				}
			},
			where: {
				id: input.id
			}
		});

		if (client) return client;
		else throw new ORPCError("NOT_FOUND");
	}),
	getBillTo: authed.clients.getBillTo.handler(
		async ({ context: ctx, input }) => {
			const client = await ctx.owned.client.findFirst({
				select: {
					billTo: true
				},
				where: {
					id: input.id
				}
			});

			if (!client) {
				throw new ORPCError("NOT_FOUND");
			}

			return client.billTo;
		}
	),
	getNextInvoiceNo: authed.clients.getNextInvoiceNo.handler(
		async ({ context: ctx, input }) => {
			const client = await ctx.owned.client.findFirst({
				select: {
					invoices: {
						take: 20,
						select: {
							invoiceNo: true
						},
						orderBy: {
							createdAt: "desc"
						}
					},
					invoiceNumberPrefix: true
				},
				where: {
					id: input.id
				}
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
	latestInvoice: authed.clients.latestInvoice.handler(
		async ({ context: ctx, input }) => {
			const { clientId } = input;

			const invoice = await ctx.owned.invoice.findFirst({
				where: { clientId },
				select: {
					id: true
				},
				orderBy: {
					createdAt: "desc"
				}
			});

			return { id: invoice?.id };
		}
	),
	create: authed.clients.create.handler(async ({ context: ctx, input }) => {
		const client = await ctx.prisma.client.create({
			data: {
				...input.client,
				distanceToClient: input.client.distanceToClient
					? parseFloat(input.client.distanceToClient)
					: undefined,
				travelTimeToClient: input.client.travelTimeToClient
					? parseFloat(input.client.travelTimeToClient)
					: undefined,
				transitRatePerKm: input.client.transitRatePerKm
					? parseFloat(input.client.transitRatePerKm)
					: undefined,
				ownerId: ctx.session.user.id
			}
		});

		if (!client) {
			throw new ORPCError("NOT_FOUND");
		}

		return client;
	}),
	update: authed.clients.update.handler(async ({ context: ctx, input }) => {
		await ctx.owned.client.assert(input.id);

		const client = await ctx.prisma.client.update({
			where: {
				id: input.id
			},
			data: {
				...input.client,
				distanceToClient: input.client.distanceToClient
					? parseFloat(input.client.distanceToClient)
					: undefined,
				travelTimeToClient: input.client.travelTimeToClient
					? parseFloat(input.client.travelTimeToClient)
					: undefined,
				transitRatePerKm: input.client.transitRatePerKm
					? parseFloat(input.client.transitRatePerKm)
					: undefined
			}
		});

		if (!client) {
			throw new ORPCError("NOT_FOUND");
		}

		return { client };
	}),
	delete: authed.clients.delete.handler(async ({ context: ctx, input }) => {
		await ctx.owned.client.assert(input.id);

		const versionedInvoice = await ctx.prisma.invoice.findFirst({
			where: { clientId: input.id, versions: { some: {} } },
			select: { id: true }
		});
		if (versionedInvoice) {
			throw new ORPCError("CONFLICT", {
				message:
					"Client has sent invoices and can't be deleted — deactivate instead"
			});
		}

		const client = await ctx.prisma.client.delete({
			where: {
				id: input.id
			}
		});

		if (!client) {
			throw new ORPCError("NOT_FOUND");
		}

		return {};
	})
};
