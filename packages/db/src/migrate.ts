import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "pg";

export const migrationsFolder = path.join(import.meta.dirname, "../migrations");

const LAST_PRISMA_MIGRATION = "20261216090000_work_session_instants";

type Executor = NodePgDatabase;

async function tableExists(db: Executor, qualifiedName: string) {
	const { rows } = await db.execute<{ exists: boolean }>(
		sql`SELECT to_regclass(${qualifiedName}) IS NOT NULL AS "exists"`
	);
	return rows[0]?.exists ?? false;
}

async function adoptPrismaDatabase(db: Executor) {
	if (!(await tableExists(db, `public."_prisma_migrations"`))) {
		if (
			(await tableExists(db, `public."User"`)) &&
			!(await tableExists(db, "drizzle.__drizzle_migrations"))
		) {
			throw new Error(
				"This database has tables but no migration history (it was likely built with `prisma db push`). Recreate it, for example with `pnpm --filter @melvin/api db:nuke`, then migrate again."
			);
		}
		return;
	}

	await db.execute(sql`CREATE SCHEMA IF NOT EXISTS drizzle`);
	await db.execute(sql`
		CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
			id SERIAL PRIMARY KEY,
			hash text NOT NULL,
			created_at bigint
		)
	`);

	const { rows: applied } = await db.execute(
		sql`SELECT 1 FROM drizzle.__drizzle_migrations LIMIT 1`
	);
	if (applied.length > 0) return;

	const { rows: prismaMigrations } = await db.execute(sql`
		SELECT 1 FROM public."_prisma_migrations"
		WHERE migration_name = ${LAST_PRISMA_MIGRATION}
			AND finished_at IS NOT NULL
			AND rolled_back_at IS NULL
	`);
	if (prismaMigrations.length === 0) {
		throw new Error(
			`This database is managed by Prisma but has not applied ${LAST_PRISMA_MIGRATION}. Apply the remaining Prisma migrations before adopting it into Drizzle.`
		);
	}

	const [baseline] = readMigrationFiles({ migrationsFolder });
	await db.execute(sql`
		INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
		VALUES (${baseline.hash}, ${baseline.folderMillis})
	`);
}

const MIGRATION_LOCK = 523_000_001;

export async function runMigrations(connectionString: string) {
	const client = new Client({ connectionString });
	await client.connect();
	try {
		const db = drizzle({ client });
		await db.execute(sql`SELECT pg_advisory_lock(${MIGRATION_LOCK})`);
		await adoptPrismaDatabase(db);
		await migrate(db, { migrationsFolder });
	} finally {
		await client.end();
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	config({ path: ["../../apps/api/.env"], quiet: true });
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error("DATABASE_URL is not set.");
	await runMigrations(url);
	console.log("Migrations applied.");
}
