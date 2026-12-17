import "../../load-env";
import { runMigrations } from "@melvin/db/migrate";
import { Client } from "pg";

const TEST_DB_NAME = process.env.TEST_DATABASE_NAME ?? "melvin_test";

function testDatabaseUrl(baseUrl: string): string {
	const url = new URL(baseUrl);
	url.pathname = `/${TEST_DB_NAME}`;
	return url.toString();
}

export default async function setup() {
	const baseUrl = process.env.DATABASE_URL;
	if (!baseUrl) {
		throw new Error(
			"DATABASE_URL is not set. Copy .env.template to .env before running integration tests."
		);
	}

	const testUrl = testDatabaseUrl(baseUrl);

	const adminUrl = new URL(testUrl);
	adminUrl.pathname = "/postgres";

	const admin = new Client({ connectionString: adminUrl.toString() });
	try {
		await admin.connect();
	} catch (error) {
		throw new Error(
			`Could not connect to Postgres — is \`pnpm --filter @melvin/api db:up\` running? ${
				error instanceof Error ? error.message : String(error)
			}`
		);
	}

	await admin.query(`DROP DATABASE IF EXISTS "${TEST_DB_NAME}" WITH (FORCE)`);
	await admin.query(`CREATE DATABASE "${TEST_DB_NAME}"`);
	await admin.end();

	await runMigrations(testUrl);

	process.env.DATABASE_URL = testUrl;
}
