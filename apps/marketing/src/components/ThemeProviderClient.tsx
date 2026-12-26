"use client";

import { ThemeProvider } from "@usesend/ui";

export function MarketingThemeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      storageKey="marketing-theme"
    >
      {children}
    </ThemeProvider>
  );
}
