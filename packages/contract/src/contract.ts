import type {
	ContractRouterClient,
	InferContractRouterInputs,
	InferContractRouterOutputs
} from "@orpc/contract";
import { activityContract } from "./procedures/activity";
import { clientContract } from "./procedures/client";
import { invoiceContract } from "./procedures/invoice";
import { logContract } from "./procedures/log";
import { pdfContract } from "./procedures/pdf";
import { regularTimeContract } from "./procedures/regular-time";
import { reportContract } from "./procedures/report";
import { supportItemContract } from "./procedures/support-item";
import { tripContract } from "./procedures/trip";
import { userContract } from "./procedures/user";

/**
 * The one API every client calls. Installed app builds lag the server, so it
 * changes additively only: new inputs are optional, outputs only gain fields,
 * and no procedure is renamed or removed while a supported build calls it.
 */
export const contract = {
	user: userContract,
	invoice: invoiceContract,
	activity: activityContract,
	supportItem: supportItemContract,
	clients: clientContract,
	pdf: pdfContract,
	trip: tripContract,
	log: logContract,
	report: reportContract,
	regularTime: regularTimeContract
};

export type Contract = typeof contract;
export type Inputs = InferContractRouterInputs<Contract>;
export type Outputs = InferContractRouterOutputs<Contract>;
export type ApiClient = ContractRouterClient<Contract>;
