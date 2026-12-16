import { describe, expect, it } from "vitest";
import {
	activityListSearch,
	clientListSearch,
	invoiceListSearch,
	reportsSearch
} from "./list-search";

describe("invoice list search params", () => {
	it("keeps a valid status, client and search", () => {
		expect(
			invoiceListSearch.parse({ status: "paid", client: "c1", q: "INV-1" })
		).toEqual({ status: "paid", client: "c1", q: "INV-1" });
	});

	it("keeps a search the router parsed as a number, as from a hand-typed ?q=14", () => {
		expect(invoiceListSearch.parse({ q: 14 })).toEqual({ q: "14" });
	});

	it("drops a status it doesn't know instead of failing the page", () => {
		expect(invoiceListSearch.parse({ status: "bogus", q: "INV" })).toEqual({
			q: "INV"
		});
	});
});

describe("activity list search params", () => {
	it("keeps the assignment filter and drops one it doesn't know", () => {
		expect(activityListSearch.parse({ assigned: "unassigned" })).toEqual({
			assigned: "unassigned"
		});
		expect(activityListSearch.parse({ assigned: "maybe" })).toEqual({});
	});
});

describe("client list search params", () => {
	it("shows inactive clients only when asked to", () => {
		expect(clientListSearch.parse({ inactive: true })).toEqual({
			inactive: true
		});
		expect(clientListSearch.parse({ inactive: "lots" })).toEqual({});
	});
});

describe("reports search params", () => {
	it("keeps a whole financial year and drops anything else", () => {
		expect(reportsSearch.parse({ fy: 2024 })).toEqual({ fy: 2024 });
		expect(reportsSearch.parse({ fy: 2024.5 })).toEqual({});
		expect(reportsSearch.parse({ fy: "last" })).toEqual({});
	});
});
