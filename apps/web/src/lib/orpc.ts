import type { ApiClient } from "@melvin/contract/contract";
import { createORPCClient, ORPCError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";

const link = new RPCLink({
	url: () => `${window.location.origin}/api/rpc`
});

export const client: ApiClient = createORPCClient(link);

export const orpc = createTanstackQueryUtils(client);

export const isNotFound = (error: unknown) =>
	error instanceof ORPCError && error.code === "NOT_FOUND";
