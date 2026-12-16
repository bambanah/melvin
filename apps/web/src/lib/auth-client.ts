import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

export const hasSession = async () => {
	const { data } = await authClient.getSession();
	return !!data;
};
