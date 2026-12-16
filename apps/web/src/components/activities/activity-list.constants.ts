import type { ActivityListSearch } from "@/lib/list-search";

export const assignedFilters = ["ALL", "UNASSIGNED", "ASSIGNED"] as const;
export type AssignedFilter = (typeof assignedFilters)[number];

export const assignedFilterSearch: Record<
	AssignedFilter,
	ActivityListSearch["assigned"]
> = {
	ALL: undefined,
	UNASSIGNED: "unassigned",
	ASSIGNED: "assigned"
};
