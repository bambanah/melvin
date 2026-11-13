import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { bankDetails } = vi.hoisted(() => ({ bankDetails: vi.fn() }));

vi.mock("@/lib/trpc", () => ({
	trpc: {
		user: {
			getBankDetails: { useQuery: () => ({ data: bankDetails() }) }
		}
	}
}));

import { MissingPaymentDetails } from "@/components/invoices/missing-payment-details";

describe("MissingPaymentDetails", () => {
	it("names each missing field and links to Account", () => {
		bankDetails.mockReturnValue({
			abn: null,
			bsb: "123456",
			bankNumber: null
		});
		render(<MissingPaymentDetails />);

		expect(
			screen.getByText("Your invoices are missing your ABN and account number")
		).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Add them in Account" })
				.getAttribute("href")
		).toBe("/dashboard/account");
	});

	it("shows nothing when the ABN and bank details are set", () => {
		bankDetails.mockReturnValue({
			abn: BigInt("12345678901"),
			bsb: "123456",
			bankNumber: "987654321"
		});
		const { container } = render(<MissingPaymentDetails />);

		expect(container.innerHTML).toBe("");
	});
});
