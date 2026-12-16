import { betterAuth } from "better-auth";
import { account, db, session, user, verification } from "@melvin/db";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sendMail } from "./email";

export const auth = betterAuth({
	database: drizzleAdapter(db, {
		provider: "pg",
		schema: { user, session, account, verification }
	}),
	socialProviders: {
		google: {
			clientId: process.env.GOOGLE_ID || "",
			clientSecret: process.env.GOOGLE_SECRET || "",
			// Single-operator app: Google sign-in only links to or signs in an
			// existing User; first-time Google emails are rejected, not created.
			disableSignUp: true
		}
	},
	emailAndPassword: {
		enabled: true,
		// Single-operator app: no self-service registration. Blocks direct
		// POSTs to /api/auth/sign-up/email (there is no sign-up UI).
		disableSignUp: true,
		// A password signup that claims an existing email would otherwise take
		// over that account through the trusted-provider link below. Do not relax.
		requireEmailVerification: true,
		sendResetPassword: async ({ user, url }) => {
			await sendMail({
				to: user.email,
				subject: "Reset your Melvin password",
				text: `Set a new password for Melvin: ${url}`
			});
		}
	},
	emailVerification: {
		sendOnSignUp: true,
		sendVerificationEmail: async ({ user, url }) => {
			await sendMail({
				to: user.email,
				subject: "Verify your Melvin email address",
				text: `Verify your email address for Melvin: ${url}`
			});
		}
	},
	account: {
		// Google's email is verified at the source, so an existing account is
		// re-linked on first sign-in rather than rejected as OAuthAccountNotLinked.
		accountLinking: { trustedProviders: ["google"] }
	},
	// Auth rows take their ids from the schema, like every other table.
	advanced: { database: { generateId: false } }
});

export const getSessionFromHeaders = (headers: Headers) =>
	auth.api.getSession({ headers });
