import supportItems from "./ndis-support-catalogue.json";

export const getSupportItemDefs = (registrationGroupName?: string) => {
	return registrationGroupName === undefined
		? supportItems
		: supportItems.filter(
				(item) => item.registrationGroupName === registrationGroupName
			);
};

export const getRegistrationGroups = () => [
	...new Set(supportItems.map((item) => item.registrationGroupName))
];

export const getSupportCategories = () => [
	...new Set(supportItems.map((item) => item.supportCategoryName))
];

/**
 * The catalogue's national price limit for a code. Undefined for a quotable
 * support (no fixed price) or a code the catalogue doesn't carry.
 */
export const getPriceLimit = (supportItemCode: string) =>
	supportItems.find((item) => item.supportItemNumber === supportItemCode)
		?.national ?? undefined;

const getGroupFromCode = (supportItemCode: string) => {
	// Identical to regex in support-item-schema, except capturing the group number (third block)
	const groupNumberMatch = supportItemCode.match(
		/^\d{2}_(?:\d{3}|\d{9})_(\d{4})_\d_\d(?:_T)?$/
	)?.[1];

	return Number(groupNumberMatch);
};

export const getNonLabourTravelCode = (supportItemCode: string) => {
	const groupNumber = getGroupFromCode(supportItemCode);

	const supportItem = supportItems.find(
		(activity) =>
			activity.registrationGroupNumber === groupNumber &&
			activity.supportItemName === "Provider travel - non-labour costs"
	);

	return supportItem?.supportItemNumber;
};

export const getActivityBasedTransportCode = (supportItemCode: string) => {
	const groupNumber = getGroupFromCode(supportItemCode);

	const supportItem = supportItems.find(
		(activity) =>
			activity.registrationGroupNumber === groupNumber &&
			activity.supportItemName === "Activity Based Transport"
	);

	return supportItem?.supportItemNumber;
};

const CATALOGUE_DAY_SUFFIXES = {
	weekday: " - Weekday Daytime",
	weeknight: " - Weekday Evening",
	saturday: " - Saturday",
	sunday: " - Sunday"
} as const;

type CatalogueDay = keyof typeof CATALOGUE_DAY_SUFFIXES;

/** Every catalogue Weekday Daytime code, with its support's description. */
export const getCatalogueWeekdaySupports = () =>
	supportItems
		.filter((item) =>
			item.supportItemName.endsWith(CATALOGUE_DAY_SUFFIXES.weekday)
		)
		.map((item) => ({
			code: item.supportItemNumber,
			description: item.supportItemName.slice(
				0,
				-CATALOGUE_DAY_SUFFIXES.weekday.length
			)
		}))
		.sort((a, b) => a.description.localeCompare(b.description));

/**
 * The catalogue's description, per-day codes and caps, and whether it is a
 * group support, for the support a Weekday Daytime code belongs to. Undefined
 * for any other code.
 */
export const getCatalogueSupport = (weekdayCode: string) => {
	const weekdayItem = supportItems.find(
		(item) =>
			item.supportItemNumber === weekdayCode &&
			item.supportItemName.endsWith(CATALOGUE_DAY_SUFFIXES.weekday)
	);
	if (!weekdayItem) return undefined;

	const description = weekdayItem.supportItemName.slice(
		0,
		-CATALOGUE_DAY_SUFFIXES.weekday.length
	);

	const days = Object.fromEntries(
		Object.entries(CATALOGUE_DAY_SUFFIXES).map(([day, suffix]) => {
			const item = supportItems.find(
				(item) =>
					item.registrationGroupNumber ===
						weekdayItem.registrationGroupNumber &&
					item.supportCategoryNumber === weekdayItem.supportCategoryNumber &&
					item.supportItemName === description + suffix
			);

			return [
				day,
				item && { code: item.supportItemNumber, priceLimit: item.national }
			];
		})
	) as Record<
		CatalogueDay,
		{ code: string; priceLimit: number | null } | undefined
	>;

	return {
		description,
		isGroup: description.startsWith("Group Activities"),
		days
	};
};
