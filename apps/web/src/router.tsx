import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const queryClient = new QueryClient();

export const router = createRouter({
	routeTree,
	context: { queryClient },
	defaultNotFoundComponent: () => <div>404 Page Not Found.</div>
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
