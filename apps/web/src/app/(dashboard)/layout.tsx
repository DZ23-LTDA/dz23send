import { DashboardProvider } from "~/providers/dashboard-provider";
import { NextAuthProvider } from "~/providers/next-auth";
import { DashboardLayout } from "./dasboard-layout";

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
        <DashboardLayout>{children}</DashboardLayout>
      </DashboardProvider>
    </NextAuthProvider>
  );
}
