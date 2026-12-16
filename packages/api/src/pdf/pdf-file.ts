import generatePDF from "./pdf-generation";

export async function invoicePdfFile(
	invoiceId: string,
	ownerId: string,
	options: { versionNumber?: number } = {}
): Promise<File | null> {
	const { pdfString, fileName } = await generatePDF(
		invoiceId,
		ownerId,
		options
	);

	if (!pdfString || !fileName) return null;

	return new File([Buffer.from(pdfString, "base64")], fileName, {
		type: "application/pdf"
	});
}
