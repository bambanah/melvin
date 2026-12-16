import type { LinkOptions } from "@tanstack/react-router";

export const navConfig: { title: string; to: LinkOptions["to"] & string }[] = [
	{ title: "Log", to: "/dashboard/log" },
	{ title: "Invoices", to: "/dashboard/invoices" },
	{ title: "Clients", to: "/dashboard/clients" },
	{ title: "Items", to: "/dashboard/support-items" },
	{ title: "Reports", to: "/dashboard/reports" }
];
