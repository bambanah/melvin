import LoginPage from "@/components/auth/login-page";
import { hasSession } from "@/lib/auth-client";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/login")({
	validateSearch: z.object({
		callbackUrl: z.string().optional().catch(undefined)
	}),
	beforeLoad: async () => {
		if (await hasSession()) throw redirect({ to: "/dashboard/invoices" });
	},
	component: LoginPage
});
