import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiPort = Number(process.env.API_PORT ?? 3001);

export default defineConfig({
	plugins: [
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		react(),
		tailwindcss(),
		sentryVitePlugin({
			org: "lachie-hughes",
			project: "javascript-nextjs",
			authToken: process.env.SENTRY_AUTH_TOKEN,
			disable: !process.env.SENTRY_AUTH_TOKEN,
			silent: !process.env.CI,
			sourcemaps: { filesToDeleteAfterUpload: ["./dist/**/*.map"] }
		})
	],
	resolve: { tsconfigPaths: true },
	build: { sourcemap: process.env.SENTRY_AUTH_TOKEN ? "hidden" : false },
	server: {
		port: Number(process.env.PORT ?? 3000),
		strictPort: true,
		proxy: {
			"/api": { target: `http://localhost:${apiPort}`, changeOrigin: false }
		}
	}
});
