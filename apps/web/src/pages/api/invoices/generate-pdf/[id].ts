import { inlinePdfContentDisposition } from "@/lib/content-disposition";
import { getServerAuthSession } from "@melvin/api/auth";
import { invoicePdfFile } from "@melvin/api/pdf/pdf-file";
import { NextApiRequest, NextApiResponse } from "next";

const request = async (request: NextApiRequest, response: NextApiResponse) => {
	if (request.method !== "GET") {
		return response
			.status(405)
			.setHeader("Allow", "GET")
			.send("Method Not Allowed");
	}

	const session = await getServerAuthSession(request);
	if (!session?.user) {
		return response.status(401).send("Unauthorized");
	}

	const { id, versionNumber } = request.query;

	const pdf = await invoicePdfFile(String(id), session.user.id, {
		versionNumber: versionNumber ? Number(versionNumber) : undefined
	});

	if (!pdf) {
		return response.status(404).send("Can't find PDF");
	}

	const bytes = Buffer.from(await pdf.arrayBuffer());

	response.writeHead(200, {
		"Content-Type": "application/pdf",
		"Content-Length": bytes.length,
		"Content-Disposition": inlinePdfContentDisposition(pdf.name)
	});

	response.end(bytes);
};

export default request;
