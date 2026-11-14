import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SupportItemSelect from "./support-item-select";

vi.mock("@/components/ui/select", () => ({
	FormSelect: ({
		options
	}: {
		options: { label: React.ReactNode; value: string }[];
	}) => (
		<ul>
			{options.map((option) => (
				<li key={option.value}>{option.label}</li>
			))}
		</ul>
	)
}));

vi.mock("@/lib/trpc", () => ({
	trpc: {
		supportItem: {
			list: {
				useQuery: () => ({
					data: {
						supportItems: [
							{
								id: "hourly",
								description: "Community access",
								rateType: "HOUR"
							},
							{ id: "km", description: "Provider travel", rateType: "KM" },
							{
								id: "group",
								description: "Group community access",
								rateType: "HOUR",
								isGroup: true
							}
						]
					}
				})
			}
		}
	}
}));

describe("SupportItemSelect", () => {
	it("leaves out per-km Support Items when hourlyOnly is set", () => {
		render(<SupportItemSelect hourlyOnly onValueChange={vi.fn()} />);

		expect(screen.getByText("Community access")).toBeTruthy();
		expect(screen.queryByText("Provider travel")).toBeNull();
	});

	it("offers every Support Item by default", () => {
		render(<SupportItemSelect onValueChange={vi.fn()} />);

		expect(screen.getByText("Provider travel")).toBeTruthy();
	});

	it("offers only group or only solo Support Items when group is set", () => {
		const { unmount } = render(
			<SupportItemSelect group onValueChange={vi.fn()} />
		);
		expect(screen.getByText("Group community access")).toBeTruthy();
		expect(screen.queryByText("Community access")).toBeNull();
		unmount();

		render(<SupportItemSelect group={false} onValueChange={vi.fn()} />);
		expect(screen.getByText("Community access")).toBeTruthy();
		expect(screen.queryByText("Group community access")).toBeNull();
	});
});
