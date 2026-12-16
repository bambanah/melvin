import { getSessionFromHeaders } from "../auth";
import { inlinePdfContentDisposition } from "./content-disposition";
import { invoicePdfFile } from "./pdf-file";

export async function handleInvoicePdfRequest(
	request: Request,
	invoiceId: string
): Promise<Response> {
	const session = await getSessionFromHeaders(request.headers);
	if (!session?.user) {
		return new Response("Unauthorized", { status: 401 });
	}

	const versionNumber = new URL(request.url).searchParams.get("versionNumber");

	const pdf = await invoicePdfFile(invoiceId, session.user.id, {
		versionNumber: versionNumber ? Number(versionNumber) : undefined
	});

	if (!pdf) {
		return new Response("Can't find PDF", { status: 404 });
	}

	return new Response(pdf, {
		headers: {
			"Content-Type": "application/pdf",
			"Content-Length": String(pdf.size),
			"Content-Disposition": inlinePdfContentDisposition(pdf.name)
		}
	});
}
