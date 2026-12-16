const config = {
	"*": "prettier --ignore-unknown --write",
	"*.{js,jsx,ts,tsx}": "eslint --fix",
	"*.{js,jsx,ts,tsx,json}": () => "pnpm type-check"
};

export default config;
