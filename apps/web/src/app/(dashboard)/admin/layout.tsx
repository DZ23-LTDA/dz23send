"use client";

import { SettingsNavButton } from "../dev-settings/settings-nav-button";
import { isCloud } from "~/utils/common";
import { api } from "~/trpc/react";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const controlsQuery = api.admin.legacySesControlsAvailable.useQuery();

  return (
    <div>
      <h1 className="text-lg font-bold">Admin</h1>
      <div className="mt-4 flex gap-4">
        {controlsQuery.data !== false ? (
          <SettingsNavButton href="/admin">
            SES Configurations
          </SettingsNavButton>
        ) : null}
        {isCloud() ? (
          <SettingsNavButton href="/admin/teams">Teams</SettingsNavButton>
        ) : null}
        {isCloud() ? (
          <SettingsNavButton href="/admin/email-analytics">
            Email analytics
          </SettingsNavButton>
        ) : null}
        {isCloud() ? (
          <SettingsNavButton href="/admin/waitlist">Waitlist</SettingsNavButton>
        ) : null}
        <SettingsNavButton href="/admin/security">Security</SettingsNavButton>
      </div>
      <div className="mt-8">{children}</div>
    </div>
  );
}
