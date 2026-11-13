import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Log } from "@/hooks/use-log";

const { promoteDay, dropDay, toast } = vi.hoisted(() => ({
	promoteDay: vi.fn(),
	dropDay: vi.fn(),
	toast: { success: vi.fn(), error: vi.fn() }
}));

vi.mock("react-toastify", () => ({ toast }));
vi.mock("@/lib/log/log-store", () => ({ dropDay }));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		useUtils: () => ({ invalidate: vi.fn() }),
		log: {
			promoteDay: { useMutation: () => ({ mutateAsync: promoteDay }) }
		}
	}
}));

import { PromoteAllButton } from "./promote-all-button";

const log = { online: true, queue: [] } as unknown as Log;
const days = ["2026-07-20", "2026-07-19", "2026-07-18"];

describe("PromoteAllButton", () => {
	beforeEach(() => vi.clearAllMocks());

	it("promotes every day and drops each from the Log", async () => {
		promoteDay.mockResolvedValue({ activityIds: ["a", "b"] });
		render(<PromoteAllButton log={log} dateKeys={days} />);

		await userEvent.click(
			screen.getByRole("button", { name: "Promote all 3 days" })
		);

		await waitFor(() =>
			expect(toast.success).toHaveBeenCalledWith(
				"Promoted 3 days into 6 Activities"
			)
		);
		expect(promoteDay.mock.calls.map(([input]) => input.date)).toEqual(
			days.map((day) => new Date(day))
		);
		expect(dropDay.mock.calls.map(([day]) => day)).toEqual(days);
	});

	it("stops at a failing day and reports how far it got", async () => {
		promoteDay
			.mockResolvedValueOnce({ activityIds: ["a"] })
			.mockRejectedValueOnce(new Error("Set a default Support Item"));
		render(<PromoteAllButton log={log} dateKeys={days} />);

		await userEvent.click(
			screen.getByRole("button", { name: "Promote all 3 days" })
		);

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Set a default Support Item (1 of 3 days promoted)"
			)
		);
		expect(promoteDay).toHaveBeenCalledTimes(2);
		expect(dropDay).toHaveBeenCalledWith("2026-07-20");
		expect(dropDay).toHaveBeenCalledTimes(1);
	});

	it("waits for captures to sync", () => {
		render(
			<PromoteAllButton
				log={{ online: true, queue: [{}] } as unknown as Log}
				dateKeys={days}
			/>
		);
		expect(
			screen.getByRole("button", { name: "Promote all 3 days" })
		).toBeDisabled();
	});
});
