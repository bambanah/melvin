import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

// E2E_PORT moves the whole suite off :3000 - parallel worktrees each run
// their own servers, and reuseExistingServer would otherwise silently test
// against whichever checkout grabbed the default port first.
const port = Number(process.env.E2E_PORT ?? 3000);
const apiPort = port + 1;

const webServer: PlaywrightTestConfig["webServer"] = process.env.CI
	? [
			{
				command: "pnpm --filter @melvin/server start",
				env: { PORT: String(port) },
				url: `http://localhost:${port}/api/auth/ok`,
				reuseExistingServer: false
			}
		]
	: [
			{
				command: "pnpm --filter @melvin/server dev",
				env: { PORT: String(apiPort) },
				url: `http://localhost:${apiPort}/api/auth/ok`,
				reuseExistingServer: true
			},
			{
				command: "pnpm --filter @melvin/web dev",
				env: { PORT: String(port), API_PORT: String(apiPort) },
				url: `http://localhost:${port}`,
				reuseExistingServer: true
			}
		];

export default defineConfig({
	globalSetup: "./e2e/setup/global.setup.ts",
	use: {
		headless: true,
		baseURL: `http://localhost:${port}/dashboard`,
		storageState: "./e2e/setup/storage-state.json",
		screenshot: "only-on-failure",
		trace: "retain-on-failure"
	},
	projects: [{ name: "e2e" }],
	reporter: [["list"], ["html", { open: "never" }]],
	testDir: "./e2e",
	webServer
});
