import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp, type ApiHandlers } from "./app";

const INDEX_HTML = "<!doctype html><title>Melvin</title>";

let webDist: string;

beforeAll(() => {
	webDist = mkdtempSync(join(tmpdir(), "melvin-web-dist-"));
	writeFileSync(join(webDist, "index.html"), INDEX_HTML);
	mkdirSync(join(webDist, "assets"));
	writeFileSync(join(webDist, "assets", "main-abc123.js"), "console.log(1)");
});

const notCalled: ApiHandlers = {
	auth: async () => new Response("auth", { status: 200 }),
	rpc: async () => undefined,
	invoicePdf: async () => new Response("pdf", { status: 200 })
};

const appWith = (api: Partial<ApiHandlers> = {}) =>
	createApp({ webDist, api: { ...notCalled, ...api } });

describe("the SPA", () => {
	it("serves index.html at the root", async () => {
		const response = await appWith().request("/");

		expect(response.headers.get("content-type")).toContain("text/html");
		expect(await response.text()).toBe(INDEX_HTML);
	});

	it("serves index.html for a deep link so the client router can take over", async () => {
		const response = await appWith().request("/dashboard/invoices?status=paid");

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("text/html");
		expect(await response.text()).toBe(INDEX_HTML);
	});
});

describe("the API", () => {
	it("answers an unknown API path with a 404, not the SPA", async () => {
		const response = await appWith().request("/api/nope");

		expect(response.status).toBe(404);
		expect(await response.text()).not.toContain("<title>");
	});

	it("hands /api/rpc calls to the RPC handler", async () => {
		const response = await appWith({
			rpc: async (request) =>
				Response.json({ path: new URL(request.url).pathname })
		}).request("/api/rpc/invoice/list", { method: "POST" });

		expect(await response.json()).toEqual({ path: "/api/rpc/invoice/list" });
	});

	it("404s an RPC path no procedure matches", async () => {
		const response = await appWith().request("/api/rpc/missing", {
			method: "POST"
		});

		expect(response.status).toBe(404);
	});

	it("hands /api/auth calls to better-auth", async () => {
		const response = await appWith({
			auth: async (request) =>
				new Response(`${request.method} ${new URL(request.url).pathname}`)
		}).request("/api/auth/sign-in/email", { method: "POST" });

		expect(await response.text()).toBe("POST /api/auth/sign-in/email");
	});

	it("serves an invoice's PDF by id", async () => {
		const response = await appWith({
			invoicePdf: async (_request, invoiceId) => new Response(invoiceId)
		}).request("/api/invoices/generate-pdf/inv-1?versionNumber=2");

		expect(await response.text()).toBe("inv-1");
	});

	it("refuses anything but GET on the PDF route", async () => {
		const response = await appWith().request(
			"/api/invoices/generate-pdf/inv-1",
			{
				method: "POST"
			}
		);

		expect(response.status).toBe(405);
		expect(response.headers.get("allow")).toBe("GET");
	});
});

describe("static files", () => {
	it("serves a built asset as itself, cached for good since its name is hashed", async () => {
		const response = await appWith().request("/assets/main-abc123.js");

		expect(await response.text()).toBe("console.log(1)");
		expect(response.headers.get("cache-control")).toContain("immutable");
	});

	it("never caches index.html, so a deploy reaches open tabs", async () => {
		for (const path of ["/", "/dashboard"]) {
			const response = await appWith().request(path);

			expect(response.headers.get("cache-control")).toBe("no-cache");
		}
	});

	it("404s a missing asset instead of answering with the SPA", async () => {
		const response = await appWith().request("/assets/gone-123.js");

		expect(response.status).toBe(404);
	});
});

describe("security headers", () => {
	it("are set on pages and API responses alike", async () => {
		for (const path of ["/dashboard", "/api/nope"]) {
			const response = await appWith().request(path);

			expect(response.headers.get("x-content-type-options")).toBe("nosniff");
			expect(response.headers.get("x-frame-options")).toBe("DENY");
			expect(response.headers.get("referrer-policy")).toBe(
				"strict-origin-when-cross-origin"
			);
			expect(response.headers.get("strict-transport-security")).toBe(
				"max-age=63072000; includeSubDomains"
			);
		}
	});
});
