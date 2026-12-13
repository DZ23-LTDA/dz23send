import "./globals.css";

import type { Metadata } from "next";
import Script from "next/script";
import { MarketingThemeProvider } from "../components/ThemeProviderClient";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const SITE_NAME = "DZ23";
const SITE_TITLE = "DZ23 — infraestrutura própria de e-mail";
const SITE_DESCRIPTION =
  "Envio transacional, encaminhamento e caixas de e-mail em módulos independentes, operados pela DZ23.";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  icons: [{ rel: "icon", url: "/favicon.ico" }],
  metadataBase: new URL(SITE_URL),
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: SITE_NAME,
    locale: "pt_BR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: SITE_URL,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="scroll-smooth bg-background"
    >
      {process.env.NODE_ENV === "production" && (
        <Script src="https://scripts.simpleanalyticscdn.com/latest.js" />
      )}
      <body className="font-mono bg-background">
        {/* System theme with isolated storage to avoid stale overrides */}
        <MarketingThemeProvider>{children}</MarketingThemeProvider>
      </body>
    </html>
  );
}
