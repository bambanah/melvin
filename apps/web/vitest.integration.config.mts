import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		environment: "node",
		include: ["./src/**/*.integration.test.ts"],
		fileParallelism: false,
		globalSetup: ["../../packages/core/src/test/global-setup.ts"],
		watch: false
	}
});
