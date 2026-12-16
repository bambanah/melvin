import { config } from "dotenv";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { Client } from "pg";
import { afterAll, beforeEach, expect, test } from "vitest";
import { migrationsFolder, runMigrations } from "./migrate";

config({ path: ["../../apps/web/.env"], quiet: true });

const DB_NAME = `${process.env.TEST_DATABASE_NAME ?? "melvin_test"}_migrate`;

function urlFor(database: string) {
	const url = new URL(process.env.DATABASE_URL ?? "");
	url.pathname = `/${database}`;
	return url.toString();
}

async function withClient<T>(
	database: string,
	run: (client: Client) => Promise<T>
) {
	const client = new Client({ connectionString: urlFor(database) });
	await client.connect();
	try {
		return await run(client);
	} finally {
		await client.end();
	}
}

const appliedHashes = () =>
	withClient(DB_NAME, async (client) => {
		const { rows } = await client.query<{ hash: string }>(
			"SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id"
		);
		return rows.map((row) => row.hash);
	});

async function buildPrismaManagedDatabase(lastMigration: string) {
	const [baseline] = readMigrationFiles({ migrationsFolder });
	await withClient(DB_NAME, async (client) => {
		for (const statement of baseline.sql) await client.query(statement);
		await client.query(`
			CREATE TABLE "_prisma_migrations" (
				id varchar(36) PRIMARY KEY,
				checksum varchar(64) NOT NULL,
				finished_at timestamptz,
				migration_name varchar(255) NOT NULL,
				logs text,
				rolled_back_at timestamptz,
				started_at timestamptz NOT NULL DEFAULT now(),
				applied_steps_count integer NOT NULL DEFAULT 0
			)
		`);
		await client.query(
			`INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name)
			VALUES ('1', 'x', now(), $1)`,
			[lastMigration]
		);
	});
}

beforeEach(async () => {
	await withClient("postgres", async (admin) => {
		await admin.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
		await admin.query(`CREATE DATABASE "${DB_NAME}"`);
	});
});

afterAll(async () => {
	await withClient("postgres", (admin) =>
		admin.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`)
	);
});

test("migrates an empty database from the baseline", async () => {
	await runMigrations(urlFor(DB_NAME));

	const [baseline] = readMigrationFiles({ migrationsFolder });
	expect(await appliedHashes()).toEqual([baseline.hash]);
});

test("adopts an up-to-date Prisma database without re-running the baseline, and keeps its rows", async () => {
	await buildPrismaManagedDatabase("20261216090000_work_session_instants");
	await withClient(DB_NAME, (client) =>
		client.query(
			`INSERT INTO "User" (id, email, name, "updatedAt") VALUES ('u1', 'a@example.com', 'A', now())`
		)
	);

	await runMigrations(urlFor(DB_NAME));
	await runMigrations(urlFor(DB_NAME));

	const [baseline] = readMigrationFiles({ migrationsFolder });
	expect(await appliedHashes()).toEqual([baseline.hash]);
	const users = await withClient(DB_NAME, (client) =>
		client.query(`SELECT email FROM "User"`)
	);
	expect(users.rows).toEqual([{ email: "a@example.com" }]);
});

test("refuses a Prisma database that has not applied the final Prisma migration", async () => {
	await buildPrismaManagedDatabase("20261104194904_add_regular_time");

	await expect(runMigrations(urlFor(DB_NAME))).rejects.toThrow(
		/has not applied 20261216090000_work_session_instants/
	);
});

test("refuses a database with tables but no migration history", async () => {
	const [baseline] = readMigrationFiles({ migrationsFolder });
	await withClient(DB_NAME, async (client) => {
		for (const statement of baseline.sql) await client.query(statement);
	});

	await expect(runMigrations(urlFor(DB_NAME))).rejects.toThrow(
		/no migration history/
	);
});
