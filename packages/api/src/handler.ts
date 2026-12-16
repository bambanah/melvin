import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/node";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getServerAuthSession } from "./auth";
import prisma from "./prisma";
import { router } from "./router";

const rpcHandler = new RPCHandler(router, {
	interceptors:
		process.env.NODE_ENV === "development"
			? [
					onError((error) => {
						console.error("❌ API call failed:", error);
					})
				]
			: []
});

/**
 * Serves an oRPC request mounted at `prefix`. Answers false when the path
 * names no procedure, leaving the response to the caller.
 */
export async function handleRpcRequest(
	req: IncomingMessage,
	res: ServerResponse,
	prefix: `/${string}`
): Promise<boolean> {
	const session = await getServerAuthSession(req);

	const { matched } = await rpcHandler.handle(req, res, {
		prefix,
		context: {
			prisma,
			session: session && {
				user: { id: session.user.id, email: session.user.email }
			}
		}
	});

	return matched;
}
