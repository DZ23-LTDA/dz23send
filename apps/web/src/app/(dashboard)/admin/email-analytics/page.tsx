import { isCloud } from "~/utils/common";
import AdminEmailAnalyticsClient from "./client";

export default function AdminEmailAnalyticsPage() {
  if (!isCloud()) {
    return (
      <div className="rounded-lg border bg-muted/30 p-6 text-sm text-muted-foreground">
        Email analytics are available only in the cloud deployment.
      </div>
    );
  }

  return <AdminEmailAnalyticsClient />;
}
