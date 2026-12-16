interface ActivityWithAllRates {
	supportItem: { supportItemRates: { clientId: string | null }[] };
}

function withOnlyClientRates<A extends ActivityWithAllRates>(
	activity: A,
	clientId: string | undefined
): A {
	return {
		...activity,
		supportItem: {
			...activity.supportItem,
			supportItemRates: activity.supportItem.supportItemRates.filter(
				(rates) => rates.clientId === clientId
			)
		}
	};
}

export const activityWithClientRates = <
	A extends ActivityWithAllRates & { client: { id: string } | null }
>(
	activity: A
): A => withOnlyClientRates(activity, activity.client?.id);

export const invoiceWithClientRates = <
	I extends { clientId: string; activities: ActivityWithAllRates[] }
>(
	invoice: I
): I => ({
	...invoice,
	activities: invoice.activities.map((activity) =>
		withOnlyClientRates(activity, invoice.clientId)
	)
});
