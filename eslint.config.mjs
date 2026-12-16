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
								"@prisma/*",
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
								"@prisma/*",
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
		files: ["packages/api/src/**", "packages/api/prisma/**"],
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
								"packages/api implements the contract without Next or the web app, so a standalone server can host it."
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
		"**/generated/**",
		"**/playwright-report/**",
		"**/test-results/**",
		".claude/worktrees/**"
	])
]);

export default eslintConfig;
