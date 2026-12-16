import { ThemeProvider } from "@/components/theme-provider";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { AppProps } from "next/app";
import { Inter, Noto_Serif, Patua_One, Roboto_Mono } from "next/font/google";
import Head from "next/head";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import "@/styles/globals.css";

import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

// Google fonts
const inter = Inter({
	subsets: ["latin"],
	variable: "--font-inter"
});
const notoSerif = Noto_Serif({
	subsets: ["latin"],
	variable: "--font-noto-serif"
});
const patuaOne = Patua_One({
	subsets: ["latin"],
	variable: "--font-patua-one",
	weight: "400"
});
const robotoMono = Roboto_Mono({
	subsets: ["latin"],
	variable: "--font-roboto-mono"
});

export default function App({ Component, pageProps }: AppProps) {
	const [queryClient] = useState(() => new QueryClient());

	return (
		<QueryClientProvider client={queryClient}>
			<main className="min-h-screen antialiased">
				<style jsx global>{`
					:root {
						--font-inter: ${inter.style.fontFamily};
						--font-noto-serif: ${notoSerif.style.fontFamily};
						--font-patua-one: ${patuaOne.style.fontFamily};
						--font-roboto-mono: ${robotoMono.style.fontFamily};
					}
				`}</style>
				<ThemeProvider attribute="class" defaultTheme="system" enableSystem>
					<Head>
						<title>Melvin</title>
						<link rel="shortcut icon" type="image/png" href="/melvin.png" />
					</Head>
					<Component {...pageProps} />

					<ToastContainer position="bottom-right" stacked={true} />

					<SpeedInsights />
				</ThemeProvider>
			</main>
		</QueryClientProvider>
	);
}
