import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
	...nextVitals,
	...nextTs,
	prettier,
	{
		settings: {
			next: { rootDir: "apps/web" }
		},
		rules: {
			"@typescript-eslint/no-require-imports": "off",
			"no-restricted-imports": [
				"error",
				{
					paths: [
						{
							name: "dayjs",
							message: "Use date-fns (+ @date-fns/tz for UTC) instead of dayjs."
						}
					],
					patterns: [
						{
							group: ["dayjs/*"],
							message: "Use date-fns (+ @date-fns/tz for UTC) instead of dayjs."
						}
					]
				}
			]
		}
	},
	{
		files: ["packages/domain/src/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [
								"@/*",
								"@melvin/*",
								"drizzle-orm",
								"drizzle-orm/*",
								"pg",
								"@orpc/*",
								"next",
								"next/*",
								"react",
								"react-dom",
								"react/*",
								"node:*"
							],
							message:
								"packages/domain is pure domain logic: it depends on nothing in the repo, no framework and no I/O."
						}
					]
				}
			]
		}
	},
	{
		files: ["packages/contract/src/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [
								"@/*",
								"@melvin/api",
								"@melvin/api/*",
								"@melvin/web",
								"@melvin/web/*",
								"@melvin/db",
								"@melvin/db/*",
								"drizzle-orm",
								"drizzle-orm/*",
								"pg",
								"@orpc/server",
								"@orpc/server/*",
								"next",
								"next/*",
								"react",
								"react-dom",
								"react/*",
								"node:*"
							],
							message:
								"packages/contract holds the API's schemas: it depends only on packages/domain."
						}
					]
				}
			]
		}
	},
	{
		files: [
			"packages/api/src/**",
			"packages/api/scripts/**",
			"packages/db/src/**"
		],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [
								"@/*",
								"@melvin/web",
								"@melvin/web/*",
								"next",
								"next/*",
								"react",
								"react-dom",
								"react/*"
							],
							message:
								"packages/api and packages/db run without Next or the web app, so a standalone server can host them."
						}
					]
				}
			]
		}
	},
	{
		files: ["apps/web/src/**"],
		ignores: ["apps/web/src/**/*.integration.test.ts"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					paths: [
						{
							name: "dayjs",
							message: "Use date-fns (+ @date-fns/tz for UTC) instead of dayjs."
						}
					],
					patterns: [
						{
							group: ["dayjs/*"],
							message: "Use date-fns (+ @date-fns/tz for UTC) instead of dayjs."
						},
						{
							group: [
								"@melvin/db",
								"@melvin/db/*",
								"drizzle-orm",
								"drizzle-orm/*"
							],
							message:
								"The web app reaches the database only through @melvin/api."
						}
					]
				}
			]
		}
	},
	globalIgnores([
		"**/.next/**",
		"**/out/**",
		"**/build/**",
		"apps/web/public/**",
		"**/next-env.d.ts",
		"**/dist/**",
		"**/playwright-report/**",
		"**/test-results/**",
		".claude/worktrees/**"
	])
]);

export default eslintConfig;
