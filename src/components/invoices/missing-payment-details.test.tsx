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
			name: "Sam",
			abn: null,
			bankName: "Sample Bank",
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

	it("names a missing bank name, which leaves every payment detail off the PDF", () => {
		bankDetails.mockReturnValue({
			name: "Sam",
			abn: BigInt("12345678901"),
			bankName: null,
			bsb: "123456",
			bankNumber: "987654321"
		});
		render(<MissingPaymentDetails />);

		expect(
			screen.getByText("Your invoices are missing your bank name")
		).toBeTruthy();
	});

	it("shows nothing when the name, ABN and bank details are set", () => {
		bankDetails.mockReturnValue({
			name: "Sam",
			abn: BigInt("12345678901"),
			bankName: "Sample Bank",
			bsb: "123456",
			bankNumber: "987654321"
		});
		const { container } = render(<MissingPaymentDetails />);

		expect(container.innerHTML).toBe("");
	});
});
