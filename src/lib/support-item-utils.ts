import { DAY_PERIODS, type DayPeriod } from "@/lib/day-period";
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
} as const satisfies Record<DayPeriod, string>;

type CatalogueItem = (typeof supportItems)[number];

const weekdaySupportDescription = ({ supportItemName }: CatalogueItem) =>
	supportItemName.endsWith(CATALOGUE_DAY_SUFFIXES.weekday)
		? supportItemName.slice(0, -CATALOGUE_DAY_SUFFIXES.weekday.length)
		: undefined;

export const getCatalogueWeekdaySupports = () =>
	supportItems
		.flatMap((item) => {
			const description = weekdaySupportDescription(item);
			return description === undefined
				? []
				: [{ code: item.supportItemNumber, description }];
		})
		.sort((a, b) => a.description.localeCompare(b.description));

export const getCatalogueSupport = (weekdayCode: string) => {
	const weekdayItem = supportItems.find(
		(item) => item.supportItemNumber === weekdayCode
	);
	const description = weekdayItem && weekdaySupportDescription(weekdayItem);
	if (!weekdayItem || description === undefined) return undefined;

	const days = Object.fromEntries(
		DAY_PERIODS.map((day) => {
			const item = supportItems.find(
				(item) =>
					item.registrationGroupNumber ===
						weekdayItem.registrationGroupNumber &&
					item.supportCategoryNumber === weekdayItem.supportCategoryNumber &&
					item.supportItemName === description + CATALOGUE_DAY_SUFFIXES[day]
			);

			return [
				day,
				item && { code: item.supportItemNumber, priceLimit: item.national }
			];
		})
	) as Record<
		DayPeriod,
		{ code: string; priceLimit: number | null } | undefined
	>;

	return {
		description,
		isGroup: description.startsWith("Group Activities"),
		days
	};
};
