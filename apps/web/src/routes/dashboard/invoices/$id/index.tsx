import InvoicePage from "@/components/invoices/invoice-page";
import Layout from "@/components/shared/layout";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/invoices/$id/")({
	component: Invoice
});

function Invoice() {
	const { id } = Route.useParams();

	return (
		<Layout>
			<InvoicePage invoiceId={id} />
		</Layout>
	);
}
