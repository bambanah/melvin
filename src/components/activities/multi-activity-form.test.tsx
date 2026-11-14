import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "react-toastify";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mutateAsync, regularTimes, lastWeekActivities, dayActivities } =
	vi.hoisted(() => ({
		mutateAsync: vi.fn(),
		lastWeekActivities: [] as unknown[],
		dayActivities: [] as unknown[],
		regularTimes: [] as {
			clientId: string;
			startTime: Date;
			endTime: Date;
			supportItemId: string;
		}[]
	}));

vi.mock("react-toastify", () => ({
	toast: { error: vi.fn(), success: vi.fn() }
}));

// Replace the client picker with a plain input so the test drives the form's
// validation/field-array wiring rather than the picker's popover internals.
vi.mock("@/components/forms/client-quick-select", () => ({
	ClientQuickSelect: ({
		value,
		onChange,
		defaultOpen
	}: {
		value: string;
		onChange: (id: string) => void;
		defaultOpen?: boolean;
	}) => (
		<input
			aria-label="client"
			data-open={defaultOpen ? "true" : "false"}
			value={value}
			onChange={(e) => onChange(e.target.value)}
		/>
	)
}));

vi.mock("@/components/forms/support-item-select", () => ({
	default: ({
		value,
		onValueChange
	}: {
		value?: string;
		onValueChange: (id: string) => void;
	}) => (
		<select
			aria-label="support item"
			value={value}
			onChange={(e) => onValueChange(e.target.value)}
		>
			<option value="default-item">Default</option>
			<option value="weekend-item">Weekend</option>
		</select>
	)
}));

vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({
			activity: {
				invalidate: vi.fn(),
				byDateRange: { invalidate: vi.fn() },
				list: { invalidate: vi.fn() },
				pending: { invalidate: vi.fn() }
			}
		}),
		user: {
			fetch: {
				useQuery: () => ({
					data: {
						defaultSupportItemId: "default-item",
						defaultGroupSupportItemId: "group-item"
					}
				})
			}
		},
		regularTime: {
			list: { useQuery: () => ({ data: regularTimes }) }
		},
		supportItem: {
			list: {
				useQuery: () => ({
					data: {
						supportItems: [
							{
								id: "default-item",
								description: "Community access",
								saturdayCode: null,
								sundayCode: null
							},
							{
								id: "weekend-item",
								description: "Weekend support",
								saturdayCode: "SAT",
								sundayCode: "SUN"
							}
						]
					}
				})
			}
		},
		activity: {
			byDateRange: {
				// Tests open the dialog on 20 Jul 2026, so last week starts on the 7th
				useQuery: ({ startDate }: { startDate: Date }) => ({
					data:
						startDate.getUTCDate() === 7 ? lastWeekActivities : dayActivities
				})
			},
			bulkAdd: {
				useMutation: () => ({ mutateAsync, isPending: false })
			}
		}
	}
}));

vi.mock("./regular-time-tab", () => ({
	RegularTimeTab: () => <div>regular time tab</div>
}));

import { MultiActivityForm } from "./multi-activity-form";

async function fillRow(
	user: ReturnType<typeof userEvent.setup>,
	rowIndex: number,
	{ client, range }: { client: string; range: string }
) {
	const clientInputs = screen.getAllByLabelText("client");
	await user.type(clientInputs[rowIndex], client);

	const timeInputs = screen.getAllByTestId("time-range-input");
	await user.type(timeInputs[rowIndex], range);
	await user.tab(); // blur → TimeRangeInput parses and commits the value
}

describe("MultiActivityForm", () => {
	beforeEach(() => {
		mutateAsync.mockReset();
		localStorage.clear();
		regularTimes.length = 0;
		lastWeekActivities.length = 0;
		dayActivities.length = 0;
		mutateAsync.mockResolvedValue({ activities: [{}], tripId: null });
	});

	it("blocks submit and shows a row error when a row ends before it starts", async () => {
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await user.click(screen.getByRole("button", { name: /add activity/i }));

		await fillRow(user, 0, { client: "client-1", range: "09:00-10:00" });
		await fillRow(user, 1, { client: "client-2", range: "13:00-09:00" });

		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() =>
			expect(
				screen.getByText(/End time must be after start time/)
			).toBeInTheDocument()
		);
		expect(mutateAsync).not.toHaveBeenCalled();
	});

	it("shows the server's reason when the save is rejected", async () => {
		mutateAsync.mockRejectedValue(
			new Error("This time overlaps with an activity for Jane (09:30 - 10:30)")
		);
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await fillRow(user, 0, { client: "client-1", range: "09:00-10:00" });
		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"This time overlaps with an activity for Jane (09:30 - 10:30)"
			)
		);
	});

	it("saves the Support Item picked under Advanced", async () => {
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await fillRow(user, 0, { client: "client-1", range: "09:00-10:00" });
		await user.click(screen.getByRole("button", { name: /advanced/i }));
		expect(screen.getByLabelText("support item")).toHaveValue("default-item");
		await user.selectOptions(
			screen.getByLabelText("support item"),
			"weekend-item"
		);

		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
		expect(mutateAsync.mock.calls[0][0].activities[0].supportItemId).toBe(
			"weekend-item"
		);
	});

	it("warns that a Saturday row bills the weekday rate when its Support Item has no Saturday code", async () => {
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-18T00:00:00")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		const warning =
			"Community access has no Saturday code, so this Activity bills a weekday rate.";
		expect(screen.getByText(warning)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: /advanced/i }));
		await user.selectOptions(
			screen.getByLabelText("support item"),
			"weekend-item"
		);
		expect(screen.queryByText(warning)).not.toBeInTheDocument();
	});

	it("submits the built payload when every row is valid", async () => {
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await user.click(screen.getByRole("button", { name: /add activity/i }));

		await fillRow(user, 0, { client: "client-1", range: "09:00-10:00" });
		await fillRow(user, 1, { client: "client-2", range: "10:00-11:00" });

		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));

		const payload = mutateAsync.mock.calls[0][0];
		expect(payload.autoCreateTrip).toBe(true);
		expect(payload.activities).toHaveLength(2);
		expect(payload.activities[0]).toMatchObject({
			clientId: "client-1",
			startTime: "09:00",
			endTime: "10:00",
			supportItemId: "default-item"
		});
		expect(payload.activities[1]).toMatchObject({
			clientId: "client-2",
			startTime: "10:00",
			endTime: "11:00"
		});
	});

	it("pre-fills a new row's start time with the previous row's end time", async () => {
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await fillRow(user, 0, { client: "client-1", range: "09:00-10:30" });
		await user.click(screen.getByRole("button", { name: /add activity/i }));

		const timeInputs = screen.getAllByTestId(
			"time-range-input"
		) as HTMLInputElement[];
		// The second row opens with its start time seeded from row one's end
		expect(timeInputs[1].value).toContain("10:30");
	});

	it("opens the Client picker on a row added with 'Add activity'", async () => {
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await user.click(screen.getByRole("button", { name: /add activity/i }));

		const pickers = screen.getAllByLabelText("client");
		expect(pickers[0]).toHaveAttribute("data-open", "false");
		expect(pickers[1]).toHaveAttribute("data-open", "true");
	});

	it("fills a solo row's times and Support Item from the Client's Regular Time", async () => {
		regularTimes.push({
			clientId: "client-1",
			startTime: new Date("1970-01-01T14:30:00Z"),
			endTime: new Date("1970-01-01T16:00:00Z"),
			supportItemId: "regular-item"
		});
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await user.type(screen.getByLabelText("client"), "client-1");
		expect(
			(screen.getByTestId("time-range-input") as HTMLInputElement).value
		).toBe("14:30-16:00");

		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
		expect(mutateAsync.mock.calls[0][0].activities[0]).toMatchObject({
			clientId: "client-1",
			startTime: "14:30",
			endTime: "16:00",
			supportItemId: "regular-item"
		});
	});

	it("fills an added row from the Client's Regular Time over the chained start time", async () => {
		regularTimes.push({
			clientId: "client-2",
			startTime: new Date("1970-01-01T14:30:00Z"),
			endTime: new Date("1970-01-01T16:00:00Z"),
			supportItemId: "regular-item"
		});
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await fillRow(user, 0, { client: "client-1", range: "09:00-10:30" });
		await user.click(screen.getByRole("button", { name: /add activity/i }));
		await user.type(screen.getAllByLabelText("client")[1], "client-2");
		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
		expect(mutateAsync.mock.calls[0][0].activities[1]).toMatchObject({
			clientId: "client-2",
			startTime: "14:30",
			endTime: "16:00",
			supportItemId: "regular-item"
		});
	});

	it("warns instead of submitting when no rows are filled", async () => {
		const { toast } = await import("react-toastify");
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date("2026-07-20T00:00:00Z")}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith("Add at least one activity")
		);
		expect(mutateAsync).not.toHaveBeenCalled();
	});

	it("reopens on the tab used last", async () => {
		const user = userEvent.setup();
		const props = { date: new Date(), open: true, onOpenChange: vi.fn() };
		const { unmount } = render(<MultiActivityForm {...props} />);

		await user.click(screen.getByRole("tab", { name: "Regular time" }));
		unmount();
		render(<MultiActivityForm {...props} />);

		expect(screen.getByRole("tab", { name: "Regular time" })).toHaveAttribute(
			"aria-selected",
			"true"
		);
		expect(screen.getByText("regular time tab")).toBeInTheDocument();
	});

	it("copies the same weekday last week into the rows, less what's already entered", async () => {
		const toActivity = ([
			clientId,
			start,
			end,
			day = "2026-07-13"
		]: string[]) => ({
			date: new Date(day),
			startTime: new Date(`1970-01-01T${start}:00Z`),
			endTime: new Date(`1970-01-01T${end}:00Z`),
			client: { id: clientId, active: true },
			supportItem: { id: "copied-item", isGroup: false },
			transportItems: []
		});
		lastWeekActivities.push(
			...[
				["client-1", "09:00", "10:00"],
				["client-2", "10:00", "11:00"],
				["client-3", "11:00", "12:00"]
			].map(toActivity)
		);
		dayActivities.push(
			toActivity(["client-3", "11:00", "12:00", "2026-07-20"])
		);
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date(2026, 6, 20)}
				open
				onOpenChange={vi.fn()}
			/>
		);

		await user.click(
			screen.getByRole("button", { name: "Copy 2 from Mon 13 Jul" })
		);
		expect(
			screen.queryByRole("button", { name: /^copy/i })
		).not.toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: /save all/i }));

		await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
		expect(mutateAsync.mock.calls[0][0].activities).toMatchObject([
			{ clientId: "client-1", startTime: "09:00", endTime: "10:00" },
			{ clientId: "client-2", startTime: "10:00", endTime: "11:00" }
		]);
		expect(mutateAsync.mock.calls[0][0].activities[0].supportItemId).toBe(
			"copied-item"
		);
	});

	it("saves and moves on to the next day without closing", async () => {
		const onOpenChange = vi.fn();
		const onSuccess = vi.fn();
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date(2026, 6, 20)}
				open
				onOpenChange={onOpenChange}
				onSuccess={onSuccess}
			/>
		);

		await fillRow(user, 0, { client: "client-1", range: "09:00-10:00" });
		await user.click(screen.getByRole("button", { name: "Save & next day" }));
		await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));

		await waitFor(() =>
			expect(screen.getByText("July 21st, 2026")).toBeInTheDocument()
		);
		expect(mutateAsync.mock.calls[0][0].activities[0].date).toEqual(
			new Date("2026-07-20")
		);
		expect(screen.getByLabelText("client")).toHaveValue("");
		expect(onOpenChange).not.toHaveBeenCalled();
		expect(onSuccess).not.toHaveBeenCalled();
	});

	it("saves the whole of last week in one click, less what's already entered", async () => {
		const toActivity = ([clientId, day]: string[]) => ({
			date: new Date(day),
			startTime: new Date("1970-01-01T09:00:00Z"),
			endTime: new Date("1970-01-01T10:00:00Z"),
			client: { id: clientId, active: true },
			supportItem: { id: "copied-item", isGroup: false },
			transportItems: []
		});
		lastWeekActivities.push(
			...[
				["client-2", "2026-07-08"],
				["client-3", "2026-07-09"],
				["client-1", "2026-07-13"]
			].map(toActivity)
		);
		dayActivities.push(toActivity(["client-3", "2026-07-16"]));
		const onOpenChange = vi.fn();
		const user = userEvent.setup();
		render(
			<MultiActivityForm
				date={new Date(2026, 6, 20)}
				open
				onOpenChange={onOpenChange}
			/>
		);

		await user.click(
			screen.getByRole("button", { name: "Save 2 from 7 Jul - 13 Jul" })
		);

		await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
		expect(
			mutateAsync.mock.calls.map(([payload]) => payload.activities)
		).toEqual([
			[
				expect.objectContaining({
					clientId: "client-2",
					date: new Date("2026-07-15")
				})
			],
			[
				expect.objectContaining({
					clientId: "client-1",
					date: new Date("2026-07-20")
				})
			]
		]);
	});

	it("warns that saving last week bills a weekday rate for a Saturday with no Saturday code", async () => {
		const toActivity = ([clientId, day, supportItemId]: string[]) => ({
			date: new Date(day),
			startTime: new Date("1970-01-01T09:00:00Z"),
			endTime: new Date("1970-01-01T10:00:00Z"),
			client: { id: clientId, active: true },
			supportItem: { id: supportItemId, isGroup: false },
			transportItems: []
		});
		lastWeekActivities.push(
			...[
				["client-1", "2026-07-10", "default-item"],
				["client-2", "2026-07-11", "default-item"],
				["client-3", "2026-07-12", "weekend-item"]
			].map(toActivity)
		);
		render(
			<MultiActivityForm
				date={new Date(2026, 6, 20)}
				open
				onOpenChange={vi.fn()}
			/>
		);

		expect(
			screen.getByRole("button", { name: "Save 3 from 7 Jul - 13 Jul" })
		).toBeInTheDocument();
		expect(
			screen.getByText(
				"Community access has no Saturday code, so Sat 18 Jul bills a weekday rate."
			)
		).toBeInTheDocument();
		expect(screen.queryByText(/Sunday code/)).not.toBeInTheDocument();
	});
});
