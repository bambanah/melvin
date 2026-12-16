import "@fontsource-variable/inter";
import "@fontsource-variable/noto-serif";
import "@fontsource-variable/roboto-mono";
import "@fontsource/patua-one";
import "@/styles/globals.css";
import "react-toastify/dist/ReactToastify.css";

import { initSentry } from "@/lib/sentry";
import { router } from "@/router";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

initSentry(router);

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<RouterProvider router={router} />
	</StrictMode>
);
