import ReportsPage from "@/components/reports/reports-page";
import Layout from "@/components/shared/layout";
import { reportsSearch } from "@/lib/list-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dashboard/reports/")({
	validateSearch: reportsSearch,
	component: Reports
});

function Reports() {
	const { fy } = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<Layout>
			<ReportsPage
				financialYear={fy}
				onFinancialYearChange={(year) =>
					navigate({ search: { fy: year }, replace: true })
				}
			/>
		</Layout>
	);
}
