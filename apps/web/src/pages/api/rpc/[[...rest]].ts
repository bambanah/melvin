import { handleRpcRequest } from "@melvin/api/handler";
import type { NextApiRequest, NextApiResponse } from "next";

// oRPC parses the request body itself.
export const config = { api: { bodyParser: false } };

export default async function handler(
	req: NextApiRequest,
	res: NextApiResponse
) {
	const matched = await handleRpcRequest(req, res, "/api/rpc");

	if (!matched) {
		res.status(404).send("Not found");
	}
}
