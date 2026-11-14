import { fireEvent, render, screen } from "@testing-library/react";
import { zodResolver } from "@hookform/resolvers/zod";
import { describe, expect, it, vi } from "vitest";
import { useForm } from "react-hook-form";
import { InvoiceFormValues, invoiceSchema } from "@/schema/invoice-schema";

vi.mock("@/components/forms/client-select", () => ({
	default: ({ onValueChange }: { onValueChange: (id: string) => void }) => (
		<button type="button" onClick={() => onValueChange("alice")}>
			Pick Alice
		</button>
	)
}));
vi.mock("@/components/forms/support-item-select", () => ({
	default: ({ onValueChange }: { onValueChange: (id: string) => void }) => (
		<>
			<button type="button" onClick={() => onValueChange("group-item")}>
				Pick group item
			</button>
			<button type="button" onClick={() => onValueChange("solo-item")}>
				Pick solo item
			</button>
			<button type="button" onClick={() => onValueChange("km-item")}>
				Pick per-km item
			</button>
		</>
	)
}));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		supportItem: {
			list: {
				useQuery: ({ isGroup }: { isGroup?: boolean }) => ({
					data: {
						supportItems: isGroup
							? [{ id: "group-item" }]
							: [
									{ id: "group-item", rateType: "HOUR" },
									{ id: "solo-item", rateType: "HOUR" },
									{ id: "km-item", rateType: "KM" }
								]
					}
				})
			}
		}
	}
}));

import { Form } from "@/components/ui/form";
import InvoiceActivityCreationForm from "./invoice-activity-creation-form";

const Harness = () => {
	const form = useForm<InvoiceFormValues>({
		resolver: zodResolver(invoiceSchema),
		defaultValues: { clientId: "bob", invoiceNo: "1", activitiesToCreate: [] }
	});
	return (
		<Form {...form}>
			<button type="button" onClick={form.handleSubmit(() => {})}>
				Save
			</button>
			<InvoiceActivityCreationForm
				control={form.control}
				getValues={form.getValues}
				setValue={form.setValue}
				watch={form.watch}
			/>
			<output>{JSON.stringify(form.watch("activitiesToCreate"))}</output>
		</Form>
	);
};

const readActivitiesToCreate = (container: HTMLElement) =>
	JSON.parse(
		container.querySelector("output")?.textContent ?? ""
	) as InvoiceFormValues["activitiesToCreate"];

describe("InvoiceActivityCreationForm", () => {
	it("keeps the other participants of a group Support Item, and clears them on a switch to a solo one", () => {
		const { container } = render(<Harness />);
		fireEvent.click(screen.getByText("+ Add Support Item"));
		fireEvent.click(screen.getByText("Pick group item"));
		fireEvent.click(screen.getByText("+ add participant"));
		fireEvent.click(screen.getByText("Pick Alice"));
		fireEvent.click(screen.getByRole("button", { name: "Add Activity" }));
		expect(readActivitiesToCreate(container)[0].groupClientIds).toEqual([
			"alice"
		]);

		fireEvent.click(screen.getByText("Pick solo item"));
		expect(readActivitiesToCreate(container)[0].groupClientIds).toEqual([]);
	});

	it("deletes an Activity row", () => {
		const { container } = render(<Harness />);
		fireEvent.click(screen.getByText("+ Add Support Item"));
		const timeInputs = () => container.querySelectorAll('input[type="time"]');
		expect(timeInputs()).toHaveLength(2);

		fireEvent.click(screen.getByRole("button", { name: "Add Activity" }));
		expect(timeInputs()).toHaveLength(4);
		fireEvent.change(timeInputs()[0], { target: { value: "09:00" } });

		fireEvent.click(
			screen.getAllByRole("button", { name: "Remove Activity" })[0]
		);
		expect(timeInputs()).toHaveLength(2);
		const [{ activities }] = readActivitiesToCreate(container);
		expect(activities).toHaveLength(1);
		expect(activities[0].startTime).toBeUndefined();
	});

	it("shows why an Activity row with blank or backwards times can't be saved", async () => {
		const { container } = render(<Harness />);
		fireEvent.click(screen.getByText("+ Add Support Item"));
		fireEvent.click(screen.getByText("Pick solo item"));
		fireEvent.click(screen.getByText("Save"));
		expect(await screen.findByText("Start time is required")).toBeTruthy();
		expect(screen.getByText("End time is required")).toBeTruthy();

		const timeInputs = container.querySelectorAll('input[type="time"]');
		fireEvent.change(timeInputs[0], { target: { value: "10:00" } });
		fireEvent.change(timeInputs[1], { target: { value: "09:00" } });
		fireEvent.click(screen.getByText("Save"));
		expect(
			await screen.findByText(/End time must be after start time/)
		).toBeTruthy();
	});

	it("asks for a distance instead of times on a per-km Support Item", async () => {
		const { container } = render(<Harness />);
		fireEvent.click(screen.getByText("+ Add Support Item"));
		fireEvent.click(screen.getByText("Pick per-km item"));
		expect(container.querySelectorAll('input[type="time"]')).toHaveLength(0);

		fireEvent.click(screen.getByText("Save"));
		expect(await screen.findByText("Distance is required")).toBeTruthy();

		fireEvent.change(screen.getByLabelText("Distance (km)"), {
			target: { value: "12" }
		});
		expect(
			readActivitiesToCreate(container)[0].activities[0].itemDistance
		).toBe(12);
	});

	it("drops the times or distance a row no longer bills on when its Support Item changes rate type", () => {
		const { container } = render(<Harness />);
		fireEvent.click(screen.getByText("+ Add Support Item"));
		fireEvent.click(screen.getByText("Pick solo item"));
		const timeInputs = container.querySelectorAll('input[type="time"]');
		fireEvent.change(timeInputs[0], { target: { value: "09:00" } });
		fireEvent.change(timeInputs[1], { target: { value: "10:00" } });

		fireEvent.click(screen.getByText("Pick per-km item"));
		fireEvent.change(screen.getByLabelText("Distance (km)"), {
			target: { value: "12" }
		});
		expect(readActivitiesToCreate(container)[0].activities[0]).toEqual({
			date: expect.any(String),
			itemDistance: 12
		});

		fireEvent.click(screen.getByText("Pick solo item"));
		expect(
			readActivitiesToCreate(container)[0].activities[0].itemDistance
		).toBeUndefined();
	});

	it("drops a moved row's times when it moves under a per-km Support Item", () => {
		const { container } = render(<Harness />);
		fireEvent.click(screen.getByText("+ Add Support Item"));
		fireEvent.click(screen.getByText("+ Add Support Item"));
		fireEvent.click(screen.getAllByText("Pick solo item")[0]);
		fireEvent.click(screen.getAllByText("Pick per-km item")[1]);
		const timeInputs = container.querySelectorAll('input[type="time"]');
		fireEvent.change(timeInputs[0], { target: { value: "09:00" } });
		fireEvent.change(timeInputs[1], { target: { value: "10:00" } });

		fireEvent.click(
			screen.getAllByRole("button", { name: "Move to next Support Item" })[0]
		);
		const [solo, km] = readActivitiesToCreate(container);
		expect(solo.activities).toHaveLength(0);
		expect(km.activities[1]).toEqual({ date: expect.any(String) });
	});
});
