import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const item = (
	id: string,
	weekdayRate: string,
	saturdayRate: string | null
) => ({
	id,
	description: `Item ${id}`,
	rateType: "HOUR",
	isGroup: false,
	weekdayCode: "01_011_0107_1_1",
	weekdayRate,
	weeknightCode: null,
	weeknightRate: null,
	saturdayCode: saturdayRate ? "01_013_0107_1_1" : null,
	saturdayRate,
	sundayCode: null,
	sundayRate: null
});

vi.stubGlobal(
	"IntersectionObserver",
	class {
		observe() {}
		disconnect() {}
	}
);
vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/trpc", () => ({
	trpc: {
		supportItem: {
			list: {
				useInfiniteQuery: () => ({
					isSuccess: true,
					data: {
						pages: [
							{
								supportItems: [
									item("under", "70", null),
									item("over", "70", "999"),
									item("capped", "73.58", null)
								]
							}
						]
					}
				})
			}
		}
	}
}));

import SupportItemList from "./support-item-list";

describe("SupportItemList", () => {
	it("marks each item's Day Rates against their price limits", () => {
		render(<SupportItemList />);

		const row = (name: RegExp) => screen.getByRole("link", { name });
		expect(row(/Item over/)).toHaveTextContent(/over price limit/i);
		expect(row(/Item under/)).toHaveTextContent(/below price limit/i);
		expect(row(/Item capped/)).not.toHaveTextContent(/price limit/i);
	});
});
