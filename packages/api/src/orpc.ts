import { contract } from "@melvin/contract/contract";
import { implement, ORPCError, ValidationError } from "@orpc/server";
import type { PrismaClient } from "../generated/prisma/client";
import { ownedDb } from "./owned";

export interface ApiContext {
	prisma: PrismaClient;
	session: { user: { id: string; email: string } } | null;
}

/** Answers invalid input with the schema's own messages, not a generic one. */
const describeInvalidInput = (error: unknown) => {
	if (
		error instanceof ORPCError &&
		error.code === "BAD_REQUEST" &&
		error.cause instanceof ValidationError
	) {
		const { issues } = error.cause;
		return new ORPCError("BAD_REQUEST", {
			message: issues.map((issue) => issue.message).join("; "),
			data: { issues },
			cause: error.cause
		});
	}
	return error;
};

export const os = implement(contract)
	.$context<ApiContext>()
	.use(async ({ next }) => {
		try {
			return await next();
		} catch (error) {
			throw describeInvalidInput(error);
		}
	});

export const authed = os.use(({ context, next }) => {
	if (!context.session?.user) {
		throw new ORPCError("UNAUTHORIZED");
	}

	return next({
		context: {
			session: context.session,
			owned: ownedDb(context.prisma, context.session.user.id)
		}
	});
});
