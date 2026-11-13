import { getNextInvoiceNo } from "@/lib/invoice-utils";
import { baseListQueryInput } from "@/lib/trpc";
import { clientSchema } from "@/schema/client-schema";
import { paginate } from "@/server/api/owned";
import { authedProcedure, router } from "@/server/api/trpc";
import { TRPCError, inferRouterOutputs } from "@trpc/server";
import { z } from "zod";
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

// A blank field clears the stored value; an absent one keeps it.
const optionalNumberUpdate = (value: string | undefined) =>
	value === undefined ? undefined : value === "" ? null : parseFloat(value);

export const clientRouter = router({
	list: authedProcedure
		.input(
			baseListQueryInput.extend({ includeInactive: z.boolean().optional() })
		)
		.query(async ({ ctx, input }) => {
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
	byId: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input, ctx }) => {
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
			else throw new TRPCError({ code: "NOT_FOUND" });
		}),
	getBillTo: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input, ctx }) => {
			const client = await ctx.owned.client.findFirst({
				select: {
					billTo: true
				},
				where: {
					id: input.id
				}
			});

			if (!client) {
				throw new TRPCError({ code: "NOT_FOUND" });
			}

			return client.billTo;
		}),
	getNextInvoiceNo: authedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ input, ctx }) => {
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
				throw new TRPCError({ code: "NOT_FOUND" });
			}

			const { nextInvoiceNo, latestInvoiceNo } = getNextInvoiceNo(
				client.invoices.map((i) => i.invoiceNo),
				client.invoiceNumberPrefix
			);

			return { nextInvoiceNo, latestInvoiceNo };
		}),
	latestInvoice: authedProcedure
		.input(z.object({ clientId: z.string() }))
		.query(async ({ input, ctx }) => {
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
		}),
	create: authedProcedure
		.input(
			z.object({
				client: clientSchema
			})
		)
		.mutation(async ({ input, ctx }) => {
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
				throw new TRPCError({
					code: "NOT_FOUND"
				});
			}

			return client;
		}),
	update: authedProcedure
		.input(
			z.object({
				id: z.string(),
				client: clientSchema
			})
		)
		.mutation(async ({ input, ctx }) => {
			await ctx.owned.client.assert(input.id);

			const client = await ctx.prisma.client.update({
				where: {
					id: input.id
				},
				data: {
					...input.client,
					distanceToClient: optionalNumberUpdate(input.client.distanceToClient),
					travelTimeToClient: optionalNumberUpdate(
						input.client.travelTimeToClient
					),
					transitRatePerKm: optionalNumberUpdate(input.client.transitRatePerKm)
				}
			});

			if (!client) {
				throw new TRPCError({
					code: "NOT_FOUND"
				});
			}

			return { client };
		}),
	delete: authedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ input, ctx }) => {
			await ctx.owned.client.assert(input.id);

			const versionedInvoice = await ctx.prisma.invoice.findFirst({
				where: { clientId: input.id, versions: { some: {} } },
				select: { id: true }
			});
			if (versionedInvoice) {
				throw new TRPCError({
					code: "CONFLICT",
					message:
						"Client has sent invoices and can't be deleted — deactivate instead"
				});
			}

			// The schema cascade-deletes Activity rows on Client delete, which
			// would silently drop unbilled work and lines on draft invoices.
			const activityCount = await ctx.prisma.activity.count({
				where: { clientId: input.id }
			});
			if (activityCount > 0) {
				throw new TRPCError({
					code: "CONFLICT",
					message: `This Client has ${activityCount} ${activityCount === 1 ? "Activity" : "Activities"} and can't be deleted - deactivate instead`
				});
			}

			// Sessions leave the Log only on Promotion, so any left are captured
			// work the cascade would silently drop.
			const sessionCount = await ctx.prisma.workSessionParticipant.count({
				where: { clientId: input.id }
			});
			if (sessionCount > 0) {
				throw new TRPCError({
					code: "CONFLICT",
					message: `This Client has ${sessionCount} ${sessionCount === 1 ? "Session in the Log and can't be deleted - promote or delete it first" : "Sessions in the Log and can't be deleted - promote or delete them first"}`
				});
			}

			const client = await ctx.prisma.client.delete({
				where: {
					id: input.id
				}
			});

			if (!client) {
				throw new TRPCError({
					code: "NOT_FOUND"
				});
			}

			return {};
		})
});

export type ClientListOutput = inferRouterOutputs<
	typeof clientRouter
>["list"]["clients"][0];

export type ClientByIdOutput = inferRouterOutputs<typeof clientRouter>["byId"];
