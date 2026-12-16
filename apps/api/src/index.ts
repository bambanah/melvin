import { serve } from "@hono/node-server";
import { auth } from "@melvin/core/auth";
import { handleRpcRequest } from "@melvin/core/handler";
import { handleInvoicePdfRequest } from "@melvin/core/pdf/pdf-response";
import * as Sentry from "@sentry/node";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "./app";
import { parseEnv } from "./env";

const env = parseEnv(process.env);

Sentry.init({
	dsn: "https://e44f99029b34cb860b4e62620da44faf@o4512211644383232.ingest.de.sentry.io/4512211653361744",
	enabled: env.NODE_ENV === "production",
	tracesSampleRate: 1
});

const webDist = env.WEB_DIST ?? resolve(import.meta.dirname, "../../web/dist");

const app = createApp({
	webDist: existsSync(webDist) ? webDist : undefined,
	api: {
		auth: (request) => auth.handler(request),
		rpc: (request) => handleRpcRequest(request, "/api/rpc"),
		invoicePdf: handleInvoicePdfRequest
	}
});

app.onError((error, c) => {
	Sentry.captureException(error);
	console.error(error);
	return c.text("Internal Server Error", 500);
});

serve(
	{
		fetch: app.fetch,
		port: env.PORT,
		hostname: process.env.HOSTNAME ?? "0.0.0.0"
	},
	() => {
		console.log(`Melvin listening on http://localhost:${env.PORT}`);
	}
);
