import { drizzle, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as relations from "./relations";
import * as tables from "./schema";

export const schema = { ...tables, ...relations };

export function createDb(connectionString = process.env.DATABASE_URL) {
	const pool = new Pool({ connectionString });
	return drizzle({
		client: pool,
		schema,
		logger: process.env.NODE_ENV === "development"
	});
}

export type Db = ReturnType<typeof createDb>;

export type DbExecutor = PgDatabase<NodePgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as { db: Db | undefined };

export const db = globalForDb.db ?? createDb();

if (process.env.NODE_ENV !== "production") globalForDb.db = db;
