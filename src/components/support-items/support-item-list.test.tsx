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
	it("flags an item with any Day Rate over its NDIS cap", () => {
		render(<SupportItemList />);

		expect(screen.getByRole("link", { name: /Item over/ })).toHaveTextContent(
			"Over NDIS cap"
		);
		expect(
			screen.getByRole("link", { name: /Item under/ })
		).not.toHaveTextContent("Over NDIS cap");
	});

	it("marks an item with a Day Rate below its NDIS cap, so a price guide rise shows", () => {
		render(<SupportItemList />);

		expect(screen.getByRole("link", { name: /Item under/ })).toHaveTextContent(
			"Below NDIS cap"
		);
		expect(
			screen.getByRole("link", { name: /Item capped/ })
		).not.toHaveTextContent("NDIS cap");
		expect(
			screen.getByRole("link", { name: /Item over/ })
		).not.toHaveTextContent("Below NDIS cap");
	});
});
