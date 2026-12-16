import { ilike, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/** Prisma's `contains` with `mode: "insensitive"`: a literal substring match. */
export function containsInsensitive(column: PgColumn, text: string): SQL {
	return ilike(column, `%${text.replace(/[\\%_]/g, "\\$&")}%`);
}
