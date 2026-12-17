import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
	{
		files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
		plugins: { react, "react-hooks": reactHooks },
		languageOptions: {
			globals: { ...globals.browser, ...globals.node }
		},
		settings: { react: { version: "detect" } },
		rules: {
			...react.configs.recommended.rules,
			...reactHooks.configs.recommended.rules,
			"react/no-unknown-property": "off",
			"react/react-in-jsx-scope": "off",
			"react/prop-types": "off"
		}
	},
	...tseslint.configs.recommended,
	{
		rules: {
			"@typescript-eslint/no-unused-vars": "warn",
			"@typescript-eslint/no-unused-expressions": "warn"
		}
	},
	prettier,
	{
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
								"@melvin/core",
								"@melvin/core/*",
								"@melvin/web",
								"@melvin/web/*",
								"@melvin/db",
								"@melvin/db/*",
								"drizzle-orm",
								"drizzle-orm/*",
								"pg",
								"@orpc/server",
								"@orpc/server/*",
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
			"packages/core/src/**",
			"packages/core/scripts/**",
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
								"@melvin/api",
								"@melvin/api/*",
								"@melvin/web",
								"@melvin/web/*",
								"react",
								"react-dom",
								"react/*"
							],
							message:
								"packages/core and packages/db run without React, the web app or the server, so apps/api can host them."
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
								"@melvin/core",
								"@melvin/core/*",
								"@melvin/db",
								"@melvin/db/*",
								"drizzle-orm",
								"drizzle-orm/*"
							],
							message: "The web app reaches the database only through the API."
						}
					]
				}
			]
		}
	},
	globalIgnores([
		"**/dist/**",
		"apps/web/public/**",
		"apps/web/src/routeTree.gen.ts",
		"**/playwright-report/**",
		"**/test-results/**",
		".claude/worktrees/**"
	])
]);

export default eslintConfig;
