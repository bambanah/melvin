import { ilike, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

export function containsInsensitive(column: PgColumn, text: string): SQL {
	return ilike(column, `%${text.replace(/[\\%_]/g, "\\$&")}%`);
}
