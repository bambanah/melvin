import { getTotalCostOfActivities } from "@melvin/domain/activity-utils";
import { billableLines } from "@melvin/domain/billing-lines";
import { round } from "@melvin/domain/generic-utils";
import { invoiceFixtures } from "@/lib/testing/invoice-fixtures";
import { expect, test } from "vitest";

test("sum of every activity's line totals equals getTotalCostOfActivities, for every invoice fixture", () => {
	for (const fixture of invoiceFixtures) {
		const rateContext = {
			userTransitRatePerKm: Number(fixture.user.transitRatePerKm ?? 0.99)
		};

		const lineTotal = round(
			fixture.invoice.activities
				.flatMap((activity) => billableLines(activity, rateContext))
				.reduce((total, line) => total + line.total, 0),
			2
		);

		expect(lineTotal).toEqual(
			getTotalCostOfActivities(fixture.invoice.activities, rateContext)
		);
	}
});
