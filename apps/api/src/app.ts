import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface ApiHandlers {
	auth: (request: Request) => Promise<Response>;
	rpc: (request: Request) => Promise<Response | undefined>;
	invoicePdf: (request: Request, invoiceId: string) => Promise<Response>;
}

interface AppOptions {
	webDist?: string;
	api: ApiHandlers;
}

const SECURITY_HEADERS = {
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"Strict-Transport-Security": "max-age=63072000; includeSubDomains"
};

export function createApp({ webDist, api }: AppOptions) {
	const app = new Hono();

	app.use("*", async (c, next) => {
		await next();
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			c.res.headers.set(name, value);
		}
	});

	app.on(["GET", "POST"], "/api/auth/*", (c) => api.auth(c.req.raw));

	app.all(
		"/api/rpc/*",
		async (c) => (await api.rpc(c.req.raw)) ?? c.notFound()
	);

	app.get("/api/invoices/generate-pdf/:id", (c) =>
		api.invoicePdf(c.req.raw, c.req.param("id"))
	);
	app.all("/api/invoices/generate-pdf/:id", (c) =>
		c.text("Method Not Allowed", 405, { Allow: "GET" })
	);

	app.all("/api/*", (c) => c.notFound());

	if (!webDist) return app;

	app.use(
		"/assets/*",
		serveStatic({
			root: webDist,
			onFound: (_path, c) => {
				c.header("Cache-Control", "public, max-age=31536000, immutable");
			}
		})
	);
	app.get("/assets/*", (c) => c.notFound());

	const indexHtml = join(webDist, "index.html");

	app.use(
		"*",
		serveStatic({
			root: webDist,
			onFound: (path, c) => {
				if (path === indexHtml) c.header("Cache-Control", "no-cache");
			}
		})
	);

	app.get("*", async (c) => {
		c.header("Cache-Control", "no-cache");
		return c.html(await readFile(indexHtml, "utf8"));
	});

	return app;
}
