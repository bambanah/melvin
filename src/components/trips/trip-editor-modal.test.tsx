import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => ({
	trpc: {
		trip: {
			create: { useMutation: () => ({}) },
			update: { useMutation: () => ({}) },
			delete: { useMutation: () => ({}) },
			removeActivity: { useMutation: () => ({}) }
		}
	}
}));

import TripEditorModal from "./trip-editor-modal";

const tripActivity = (id: string, hour: number, status: string) => ({
	id,
	date: new Date("2026-11-10T00:00:00Z"),
	startTime: new Date(Date.UTC(1970, 0, 1, hour)),
	endTime: new Date(Date.UTC(1970, 0, 1, hour + 1)),
	transitDistance: null,
	transitDuration: null,
	tripId: "t1",
	client: {
		id: `c-${id}`,
		name: `Client ${id}`,
		distanceToClient: 5,
		travelTimeToClient: 10,
		transitRatePerKm: null
	},
	supportItem: { isGroup: false },
	invoice: { id: "i1", invoiceNo: "INV-7", status, versions: [] }
});

const renderTrip = (status: string) =>
	render(
		<TripEditorModal
			mode="edit"
			trip={
				{
					id: "t1",
					date: new Date("2026-11-10T00:00:00Z"),
					activities: [
						tripActivity("a", 9, status),
						tripActivity("b", 11, status)
					],
					interClientLegs: []
				} as never
			}
			open
			onOpenChange={() => {}}
			onSuccess={() => {}}
		/>
	);

describe("TripEditorModal", () => {
	it("warns that changes affect a draft invoice", () => {
		renderTrip("CREATED");

		expect(screen.getByText(/contains invoiced activities/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "Delete Trip" })).toBeTruthy();
	});

	it("points to amending the invoice instead of editing once it is sent", () => {
		renderTrip("SENT");

		expect(
			screen.getByRole("link", { name: /INV-7/ }).getAttribute("href")
		).toBe("/dashboard/invoices/i1");
		expect(screen.queryByRole("button", { name: "Delete Trip" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Save Changes" })).toBeNull();
		expect(screen.queryByLabelText("Distance (km)")).toBeNull();
	});
});

describe("TripEditorModal create mode", () => {
	it("leaves Activities on a sent invoice out of the eligible list", () => {
		const activity = (id: string, hour: number, status: string | null) => ({
			...tripActivity(id, hour, status ?? "CREATED"),
			tripId: null,
			invoice: status
				? { id: "i1", invoiceNo: "INV-7", status, versions: [] }
				: null
		});

		render(
			<TripEditorModal
				mode="create"
				date={new Date("2026-11-10T00:00:00Z")}
				activities={
					[
						activity("a", 9, null),
						activity("b", 11, "CREATED"),
						activity("c", 13, "SENT")
					] as never
				}
				open
				onOpenChange={() => {}}
				onSuccess={() => {}}
			/>
		);

		expect(screen.getByText("Client a")).toBeTruthy();
		expect(screen.getByText("Client b")).toBeTruthy();
		expect(screen.queryByText("Client c")).toBeNull();
	});
});
