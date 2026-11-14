import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { format } from "date-fns";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { modify, toastError, searchParams, regularTime, supportItems } =
	vi.hoisted(() => ({
		modify: vi.fn(),
		toastError: vi.fn(),
		searchParams: { current: null as URLSearchParams | null },
		regularTime: { claimsTravel: true },
		supportItems: [
			{
				id: "s1",
				description: "Community access",
				rateType: "HOUR",
				weekdayCode: "04_104_0125_6_1",
				saturdayCode: null,
				sundayCode: "04_106_0125_6_1"
			}
		]
	}));

vi.mock("react-toastify", () => ({
	toast: { success: vi.fn(), error: toastError }
}));
vi.mock("next/router", () => ({
	useRouter: () => ({ back: vi.fn(), push: vi.fn() })
}));
vi.mock("next/navigation", () => ({
	useSearchParams: () => searchParams.current
}));
vi.mock("@/components/forms/client-select", () => ({
	default: ({
		onValueChange,
		value
	}: {
		onValueChange: (id: string) => void;
		value: string;
	}) => (
		<select
			aria-label="client"
			value={value}
			onChange={(e) => onValueChange(e.target.value)}
		>
			<option value="" />
			<option value="c1">Ann</option>
		</select>
	)
}));
vi.mock("@/components/forms/support-item-select", async () => {
	const { useEffect } = await vi.importActual<typeof import("react")>("react");
	const SupportItemSelect = ({
		setSupportItems
	}: {
		setSupportItems: (items: typeof supportItems) => void;
	}) => {
		useEffect(() => setSupportItems(supportItems), [setSupportItems]);
		return null;
	};
	return { default: SupportItemSelect };
});
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({}),
		activity: {
			add: { useMutation: () => ({ mutateAsync: vi.fn() }) },
			modify: { useMutation: () => ({ mutateAsync: modify }) }
		},
		trip: { removeActivity: { useMutation: () => ({}) } },
		user: { fetch: { useQuery: () => ({}) } },
		regularTime: {
			list: {
				useQuery: () => ({
					data: [
						{
							clientId: "c1",
							startTime: new Date("1970-01-01T09:30:00Z"),
							endTime: new Date("1970-01-01T12:00:00Z"),
							supportItemId: "s1",
							claimsTravel: regularTime.claimsTravel
						}
					]
				})
			}
		},
		clients: {
			byId: {
				useQuery: () => ({
					data: { id: "c1", distanceToClient: 12, travelTimeToClient: 25 }
				})
			}
		}
	}
}));

import ActivityForm from "./activity-form";

describe("ActivityForm", () => {
	beforeEach(() => {
		searchParams.current = null;
		regularTime.claimsTravel = true;
	});

	it("fills the times from the picked Client's Regular Time", async () => {
		render(<ActivityForm />);

		await userEvent.selectOptions(screen.getByLabelText("client"), "c1");

		expect(screen.getByDisplayValue("09:30")).toBeTruthy();
		expect(screen.getByDisplayValue("12:00")).toBeTruthy();
	});

	it("fills the return trip when the Regular Time claims travel", async () => {
		render(<ActivityForm />);

		await userEvent.selectOptions(screen.getByLabelText("client"), "c1");

		expect(
			screen.getByLabelText<HTMLInputElement>("Transit Distance").value
		).toBe("24");
	});

	it("leaves travel blank when the Regular Time doesn't claim it", async () => {
		regularTime.claimsTravel = false;
		render(<ActivityForm />);

		await userEvent.selectOptions(screen.getByLabelText("client"), "c1");

		expect(screen.getByDisplayValue("09:30")).toBeTruthy();
		expect(
			screen.getByLabelText<HTMLInputElement>("Transit Distance").value
		).toBe("");
		expect(
			screen.getByLabelText<HTMLInputElement>("Transit Duration").value
		).toBe("");
	});

	it("starts on the Client in the URL with their Regular Time", () => {
		searchParams.current = new URLSearchParams({ client: "c1" });
		render(<ActivityForm />);

		expect(screen.getByLabelText<HTMLSelectElement>("client").value).toBe("c1");
		expect(screen.getByDisplayValue("09:30")).toBeTruthy();
		expect(screen.getByDisplayValue("12:00")).toBeTruthy();
	});

	it("starts a duplicate on the copied Client and times, dated today", () => {
		render(
			<ActivityForm
				template={{
					client: { id: "c1" },
					supportItem: { id: "s1" },
					startTime: new Date("1970-01-01T14:00:00Z"),
					endTime: new Date("1970-01-01T16:15:00Z")
				}}
			/>
		);

		expect(screen.getByLabelText<HTMLSelectElement>("client").value).toBe("c1");
		expect(screen.getByDisplayValue("14:00")).toBeTruthy();
		expect(screen.getByDisplayValue("16:15")).toBeTruthy();
		expect(screen.getByText(format(new Date(), "PP"))).toBeTruthy();
		expect(screen.getByRole("button", { name: "Create" })).toBeTruthy();
	});

	it("shows the server's reason when saving fails", async () => {
		modify.mockRejectedValueOnce(
			new Error("Invoice INV-7 is sent — amend it first")
		);

		render(
			<ActivityForm
				existingActivity={
					{
						id: "a1",
						date: new Date("2026-11-10T00:00:00Z"),
						client: { id: "c1" },
						supportItem: { id: "s1" },
						startTime: new Date("1970-01-01T09:00:00Z"),
						endTime: new Date("1970-01-01T11:00:00Z")
					} as never
				}
			/>
		);

		await userEvent.click(screen.getByRole("button", { name: "Update" }));

		await waitFor(() =>
			expect(toastError).toHaveBeenCalledWith(
				"Invoice INV-7 is sent — amend it first"
			)
		);
	});

	it("shows the invoice lock instead of the form when the invoice is sent", () => {
		render(
			<ActivityForm
				existingActivity={
					{
						id: "a1",
						date: new Date("2026-11-10T00:00:00Z"),
						client: { id: "c1" },
						supportItem: { id: "s1" },
						invoice: {
							id: "inv1",
							invoiceNo: "INV-7",
							displayInvoiceNo: "INV-7",
							status: "SENT"
						}
					} as never
				}
			/>
		);

		expect(screen.getByText(/INV-7, which is sent/)).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Open INV-7" }).getAttribute("href")
		).toBe("/dashboard/invoices/inv1");
		expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
	});

	it("warns that a Saturday Activity bills the weekday rate when its Support Item has no Saturday code", async () => {
		const activityOn = (date: string) =>
			({
				id: "a1",
				date: new Date(date),
				client: { id: "c1" },
				supportItem: { id: "s1" },
				startTime: new Date("1970-01-01T09:00:00Z"),
				endTime: new Date("1970-01-01T11:00:00Z")
			}) as never;
		const warning =
			"Community access has no Saturday code, so this Activity bills a weekday rate.";

		const { unmount } = render(
			<ActivityForm existingActivity={activityOn("2026-11-14T00:00:00Z")} />
		);
		expect(await screen.findByText(warning)).toBeTruthy();
		unmount();

		render(
			<ActivityForm existingActivity={activityOn("2026-11-15T00:00:00Z")} />
		);
		await waitFor(() =>
			expect(
				screen.queryByText(/so this Activity bills a weekday rate/)
			).toBeNull()
		);
	});
});
