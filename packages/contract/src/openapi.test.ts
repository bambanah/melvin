import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { expect, test } from "vitest";
import { contract } from "./contract";

const generateDocument = () =>
	new OpenAPIGenerator({
		schemaConverters: [new ZodToJsonSchemaConverter()]
	}).generate(contract, { info: { title: "Melvin", version: "1" } });

const outputSchema = (
	document: Awaited<ReturnType<typeof generateDocument>>,
	path: string
) =>
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	(document.paths?.[path]?.post as any).responses["200"].content[
		"application/json"
	].schema;

test("the contract describes Decimal and BigInt outputs as strings", async () => {
	const document = await generateDocument();
	const user = outputSchema(document, "/user/fetch");

	expect(user.properties.transitRatePerKm).toEqual({ type: "string" });
	expect(user.properties.abn.anyOf).toContainEqual({ type: "string" });
	expect(user.properties.bankNumber.anyOf).toContainEqual({ type: "string" });
});
