import {
	getActivityBasedTransportCode,
	getCatalogueSupport,
	getCatalogueWeekdaySupports,
	getNonLabourTravelCode,
	getPriceLimit,
	getRegistrationGroups,
	getSupportCategories,
	getSupportItemDefs
} from "@/lib/support-item-utils";
import { expect, test } from "vitest";

test("Should return correct provider travel - non-labour costs code", () => {
	expect(getNonLabourTravelCode("04_104_0125_6_1")).toEqual("04_799_0125_6_1");
	expect(getNonLabourTravelCode("04_102_0136_6_1")).toEqual("04_799_0136_6_1");

	// 9-digit middle block is a valid code shape
	expect(getNonLabourTravelCode("04_123456789_0125_6_1")).toEqual(
		"04_799_0125_6_1"
	);

	// _T suffix is a valid code shape
	expect(getNonLabourTravelCode("04_104_0125_6_1_T")).toEqual(
		"04_799_0125_6_1"
	);

	// Group with no non-labour travel item in the catalogue
	expect(getNonLabourTravelCode("04_104_9999_6_1")).toEqual(undefined);

	// Malformed codes
	expect(getNonLabourTravelCode("not-a-code")).toEqual(undefined);
	expect(getNonLabourTravelCode("04_1044_0125_6_1")).toEqual(undefined);
	expect(getNonLabourTravelCode("")).toEqual(undefined);
});

test("Should return correct activity based transport code", () => {
	expect(getActivityBasedTransportCode("04_104_0125_6_1")).toEqual(
		"04_590_0125_6_1"
	);

	// 9-digit middle block is a valid code shape
	expect(getActivityBasedTransportCode("04_123456789_0125_6_1")).toEqual(
		"04_590_0125_6_1"
	);

	// _T suffix is a valid code shape
	expect(getActivityBasedTransportCode("04_104_0125_6_1_T")).toEqual(
		"04_590_0125_6_1"
	);

	// Group with no activity based transport item in the catalogue
	expect(getActivityBasedTransportCode("04_104_9999_6_1")).toEqual(undefined);

	// Malformed codes
	expect(getActivityBasedTransportCode("not-a-code")).toEqual(undefined);
	expect(getActivityBasedTransportCode("04_1044_0125_6_1")).toEqual(undefined);
	expect(getActivityBasedTransportCode("")).toEqual(undefined);
});

test("should return the national price limit only for priced supports", () => {
	expect(getPriceLimit("01_002_0107_1_1")).toEqual(82.57);

	// Quotable support - no fixed price in the catalogue
	expect(getPriceLimit("01_003_0107_1_1")).toEqual(undefined);

	// A code the provider invented, absent from the catalogue
	expect(getPriceLimit("01_001_9999_9_9")).toEqual(undefined);
	expect(getPriceLimit("")).toEqual(undefined);
});

test("should get support categories", () => {
	const supportCategories = getSupportCategories();
	expect(supportCategories.length).toEqual(15);
});

test("should get registration groups", () => {
	const registrationGroups = getRegistrationGroups();
	expect(registrationGroups.length).toEqual(36);
});

test("should get support items", () => {
	const supportItems = getSupportItemDefs("Group And Centre Based Activities");
	expect(supportItems.length).toEqual(14);
});

// Regression net for catalogue refreshes: the travel/ABT lookups match on the
// exact `supportItemName` strings above. If a future catalogue renames those
// items, these lookups silently return undefined and drop every invoice's
// travel line — so pin that they resolve to a defined code for a group-0125
// (community access) and group-0136 (group activities) item.
test("travel/ABT lookups resolve to a defined code for the billed 0125/0136 families", () => {
	expect(getNonLabourTravelCode("04_104_0125_6_1")).toBeDefined();
	expect(getActivityBasedTransportCode("04_104_0125_6_1")).toBeDefined();
	expect(getNonLabourTravelCode("04_102_0136_6_1")).toBeDefined();
	expect(getActivityBasedTransportCode("04_102_0136_6_1")).toBeDefined();
});

test("should find a Weekday Daytime code's description and per-day codes and caps", () => {
	expect(getCatalogueSupport("04_104_0125_6_1")).toEqual({
		description: "Access Community Social and Rec Activ - Standard",
		isGroup: false,
		days: {
			weekday: { code: "04_104_0125_6_1", priceLimit: 73.58 },
			weeknight: { code: "04_103_0125_6_1", priceLimit: 81.07 },
			saturday: { code: "04_105_0125_6_1", priceLimit: 103.54 },
			sunday: { code: "04_106_0125_6_1", priceLimit: 133.5 }
		}
	});

	expect(getCatalogueSupport("04_102_0136_6_1")?.isGroup).toEqual(true);

	// Not a Weekday Daytime code
	expect(getCatalogueSupport("04_105_0125_6_1")).toEqual(undefined);
	expect(getCatalogueSupport("")).toEqual(undefined);
});

test("should list every Weekday Daytime code A-Z by description", () => {
	const supports = getCatalogueWeekdaySupports();

	expect(supports).toHaveLength(31);
	expect(supports).toContainEqual({
		code: "04_104_0125_6_1",
		description: "Access Community Social and Rec Activ - Standard"
	});
	expect(supports.map((s) => s.description)).toEqual(
		supports.map((s) => s.description).sort((a, b) => a.localeCompare(b))
	);
});
