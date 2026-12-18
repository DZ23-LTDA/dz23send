import "./globals.css";

import type { Metadata } from "next";
import Script from "next/script";
import { MarketingThemeProvider } from "../components/ThemeProviderClient";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001";
const SITE_NAME = "DZ23";
const SITE_TITLE = "DZ23 — infraestrutura própria de e-mail";
const SITE_DESCRIPTION =
  "Envio transacional, encaminhamento e caixas de e-mail em módulos independentes, operados pela DZ23.";
const IS_PUBLIC_SITE = !SITE_URL.includes("localhost");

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
    images: [
      {
        url: "/hero-light.webp",
        width: 3456,
        height: 1914,
        alt: "Painel da infraestrutura de e-mail DZ23",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: IS_PUBLIC_SITE,
    follow: true,
  },
  alternates: {
    canonical: "/",
  },
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Web",
  description: SITE_DESCRIPTION,
  url: SITE_URL,
  provider: {
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className="scroll-smooth bg-background"
    >
      {process.env.NODE_ENV === "production" && (
        <Script src="https://scripts.simpleanalyticscdn.com/latest.js" />
      )}
      <body className="font-mono bg-background">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {/* System theme with isolated storage to avoid stale overrides */}
        <MarketingThemeProvider>{children}</MarketingThemeProvider>
      </body>
    </html>
  );
}
