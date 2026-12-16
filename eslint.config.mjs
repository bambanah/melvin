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
								"@trpc/*",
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
	globalIgnores([
		"**/.next/**",
		"**/out/**",
		"**/build/**",
		"apps/web/public/**",
		"**/next-env.d.ts",
		"**/playwright-report/**",
		"**/test-results/**",
		".claude/worktrees/**"
	])
]);

export default eslintConfig;
