import * as Sentry from "@sentry/react";
import type { router as appRouter } from "@/router";

export function initSentry(router: typeof appRouter) {
	Sentry.init({
		dsn: "https://e44f99029b34cb860b4e62620da44faf@o4512211644383232.ingest.de.sentry.io/4512211653361744",
		enabled: import.meta.env.PROD,
		integrations: [
			Sentry.tanstackRouterBrowserTracingIntegration(router),
			Sentry.replayIntegration()
		],
		tracesSampleRate: 1,
		replaysSessionSampleRate: 0.1,
		replaysOnErrorSampleRate: 1.0
	});
}
