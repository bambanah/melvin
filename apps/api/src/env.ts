import { z } from "zod";

const envSchema = z.object({
	NODE_ENV: z.enum(["development", "test", "production"]).optional(),
	DATABASE_URL: z.string().min(1),
	BETTER_AUTH_SECRET: z.string().min(1),
	BETTER_AUTH_URL: z.url().optional(),
	GOOGLE_ID: z.string().optional(),
	GOOGLE_SECRET: z.string().optional(),
	EMAIL_SERVER: z.string().optional(),
	EMAIL_FROM: z.string().optional(),
	PORT: z.coerce.number().int().positive().default(3000),
	WEB_DIST: z.string().optional()
});

export function parseEnv(env: NodeJS.ProcessEnv) {
	const result = envSchema.safeParse(env);

	if (!result.success) {
		throw new Error(
			`Invalid environment variables:\n${z.prettifyError(result.error)}`
		);
	}

	return result.data;
}
