import { notFound } from "next/navigation";

import { env } from "~/env";

export default function CampaignsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (!env.DZ23_ENABLE_MARKETING) {
    notFound();
  }

  return children;
}
