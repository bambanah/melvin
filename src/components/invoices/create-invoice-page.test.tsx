import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, pending } = vi.hoisted(() => ({
	router: { query: {} as Record<string, string>, isReady: true },
	pending: {
		data: {} as Record<string, { date: Date; client: { id: string } }[]>
	}
}));

vi.mock("next/router", () => ({ useRouter: () => router }));
vi.mock("next/head", () => ({ default: () => null }));
vi.mock("@/components/shared/layout", () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));
vi.mock("@/components/invoices/create-all-invoices", () => ({
	CreateAllInvoices: () => null
}));
vi.mock("@/components/invoices/invoice-form", () => ({
	default: ({ defaultClientId }: { defaultClientId?: string }) => (
		<p>opens on {defaultClientId}</p>
	)
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({}),
		invoice: { create: { useMutation: () => ({}) } },
		activity: {
			pending: {
				useQuery: () => pending
			}
		}
	}
}));

import CreateInvoice from "@/pages/dashboard/invoices/create";

describe("CreateInvoice", () => {
	beforeEach(() => {
		router.query = {};
		pending.data = {
			Ann: [{ date: new Date("2026-01-05"), client: { id: "ann" } }],
			Ben: [{ date: new Date("2026-01-06"), client: { id: "ben" } }]
		};
	});

	it("opens on the first Client with Pending Activities", () => {
		render(<CreateInvoice />);
		expect(screen.getByText("opens on ann")).toBeInTheDocument();
	});

	it("opens on the Client given in ?client=", () => {
		router.query = { client: "ben" };
		render(<CreateInvoice />);
		expect(screen.getByText("opens on ben")).toBeInTheDocument();
	});

	it("skips a Client whose only Pending Activities are after today", () => {
		pending.data.Ann = [
			{ date: new Date("2999-01-05"), client: { id: "ann" } }
		];
		render(<CreateInvoice />);
		expect(screen.getByText("opens on ben")).toBeInTheDocument();
	});
});
