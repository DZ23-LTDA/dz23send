import "./globals.css";

import { Toaster } from "@usesend/ui/src/toaster";
import { AppThemeProvider } from "~/components/ThemeProviderClient";

import { TRPCReactProvider } from "~/trpc/react";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "DZ23SEND — Email infrastructure for teams",
  description: "Plataforma própria de envio, encaminhamento e caixas de e-mail",
  icons: [{ rel: "icon", url: "/dz23send-favicon.svg", type: "image/svg+xml" }],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className="bg-sidebar-background">
      <body
        className="font-sans app bg-sidebar-background"
      >
        <AppThemeProvider>
          <Toaster />
          <TRPCReactProvider>{children}</TRPCReactProvider>
        </AppThemeProvider>
      </body>
    </html>
  );
}
