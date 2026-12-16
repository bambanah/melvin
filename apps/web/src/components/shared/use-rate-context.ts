import { useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

/**
 * The current user's effective transit rate, for `getTotalCostOfActivities`'s
 * `rateContext`. Undefined while `user.fetch` is loading; `user.fetch` is
 * already cached by react-query elsewhere, so this adds no new network call.
 */
export function useRateContext(): { userTransitRatePerKm: number } | undefined {
	const { data: user } = useQuery(orpc.user.fetch.queryOptions());

	if (!user) return undefined;

	return { userTransitRatePerKm: Number(user.transitRatePerKm ?? 0.99) };
}
