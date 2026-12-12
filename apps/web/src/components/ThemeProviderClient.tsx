"use client";

import { ThemeProvider } from "@usesend/ui";

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  return <ThemeProvider attribute="class" defaultTheme="system" enableSystem>{children}</ThemeProvider>;
}
