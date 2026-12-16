import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [react()],
	resolve: { tsconfigPaths: true },
	test: {
		environment: "jsdom",
		include: ["./src/**/*.test.?(c|m)[jt]s?(x)"],
		exclude: [...configDefaults.exclude, "./src/**/*.integration.test.ts"],
		setupFiles: ["./src/test/setup.ts"],
		watch: false
	}
});
