import { DashboardProvider } from "~/providers/dashboard-provider";
import { NextAuthProvider } from "~/providers/next-auth";
import { DashboardLayout } from "./dasboard-layout";
import { PasskeyOnboarding } from "./passkey-onboarding";

// Dashboard pages depend on authenticated session, TRPC and client UI
// providers. Static prerendering evaluates those hooks without their runtime
// contexts and makes the production build fail on otherwise valid routes.
export const dynamic = "force-dynamic";

export default function AuthenticatedDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <NextAuthProvider>
      <DashboardProvider>
        <DashboardLayout><PasskeyOnboarding />{children}</DashboardLayout>
      </DashboardProvider>
    </NextAuthProvider>
  );
}
