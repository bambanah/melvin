import { os } from "../orpc";
import { activityRouter } from "./activity";
import { clientRouter } from "./client";
import { invoiceRouter } from "./invoice";
import { logRouter } from "./log";
import { pdfRouter } from "./pdf";
import { regularTimeRouter } from "./regular-time";
import { reportRouter } from "./report";
import { supportItemRouter } from "./support-item";
import { tripRouter } from "./trip";
import { userRouter } from "./user";

export const router = os.router({
	user: userRouter,
	invoice: invoiceRouter,
	activity: activityRouter,
	supportItem: supportItemRouter,
	clients: clientRouter,
	pdf: pdfRouter,
	trip: tripRouter,
	log: logRouter,
	report: reportRouter,
	regularTime: regularTimeRouter
});

export type Router = typeof router;
