import type { Outputs } from "./contract";

export type UserFetchOutput = Outputs["user"]["fetch"];

export type ClientListOutput = Outputs["clients"]["list"]["clients"][number];
export type ClientByIdOutput = Outputs["clients"]["byId"];

export type SupportItemListOutput =
	Outputs["supportItem"]["list"]["supportItems"][number];
export type SupportItemByIdOutput = Outputs["supportItem"]["byId"];

export type InvoiceListOutput = Outputs["invoice"]["list"]["invoices"][number];
export type InvoiceByIdOutput = Outputs["invoice"]["byId"];

export type ActivityListOutput = Outputs["activity"]["list"];
export type ActivityByIdOutput = Outputs["activity"]["byId"];
export type ActivityByDateRangeOutput = Outputs["activity"]["byDateRange"];
export type ActivityUnbilledListOutput = Outputs["activity"]["unbilledList"];

export type TripRouterOutput = Outputs["trip"];
export type LogRouterOutput = Outputs["log"];

export type {
	BillingReport,
	FinancialYearTotal,
	MonthTotal
} from "./procedures/report";
