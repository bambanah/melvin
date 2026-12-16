import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { getSessionFromHeaders } from "./auth";
import { db } from "@melvin/db";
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

export async function handleRpcRequest(
	request: Request,
	prefix: `/${string}`
): Promise<Response | undefined> {
	const session = await getSessionFromHeaders(request.headers);

	const { response } = await rpcHandler.handle(request, {
		prefix,
		context: {
			db,
			session: session && {
				user: { id: session.user.id, email: session.user.email }
			}
		}
	});

	return response;
}
