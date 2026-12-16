import { ThemeProvider } from "@/components/theme-provider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { ToastContainer } from "react-toastify";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
	{ component: Root }
);

function Root() {
	const { queryClient } = Route.useRouteContext();

	return (
		<QueryClientProvider client={queryClient}>
			<main className="min-h-screen antialiased">
				<ThemeProvider attribute="class" defaultTheme="system" enableSystem>
					<Outlet />
					<ToastContainer position="bottom-right" stacked={true} />
				</ThemeProvider>
			</main>
		</QueryClientProvider>
	);
}
