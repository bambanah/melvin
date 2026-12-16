import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		environment: "node",
		include: [
			"./src/**/*.integration.test.ts",
			"./scripts/**/*.integration.test.ts"
		],
		fileParallelism: false,
		globalSetup: ["./src/test/global-setup.ts"],
		watch: false
	}
});
