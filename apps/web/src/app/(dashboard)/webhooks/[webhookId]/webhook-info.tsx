"use client";

import { type Webhook } from "@prisma/client";
import { formatDistanceToNow } from "date-fns";
import { api } from "~/trpc/react";
import { Badge } from "@usesend/ui/src/badge";
import { WebhookStatusBadge } from "../webhook-status-badge";

export function WebhookInfo({
  webhook,
}: {
  webhook: Omit<Webhook, "secret" | "teamId">;
}) {
  const domainsQuery = api.domain.domains.useQuery();

  const domainNameById = new Map(
    (domainsQuery.data ?? []).map((domain) => [domain.id, domain.name]),
  );
  const selectedDomainLabels = (webhook.domainIds ?? []).map(
    (domainId) => domainNameById.get(domainId) ?? `Domain #${domainId}`,
  );

  return (
    <div className="flex items-start gap-6 justify-between mt-5 mb-10">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Events</span>
        <div className="flex items-center gap-1 flex-wrap font-mono text-sm">
          {webhook.eventTypes.length === 0 ? (
            <span className="text-sm">All events</span>
          ) : (
            <>
              {webhook.eventTypes.slice(0, 2).map((event) => (
                <Badge key={event} variant="outline">
                  {event}
                </Badge>
              ))}
              {webhook.eventTypes.length > 2 && (
                <span className="text-xs text-muted-foreground">
                  +{webhook.eventTypes.length - 2} more
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Domains</span>
        <div className="flex items-center gap-1 flex-wrap text-sm">
          {(webhook.domainIds ?? []).length === 0 ? (
            <span className="text-sm">All domains</span>
          ) : (
            <>
              {selectedDomainLabels.slice(0, 2).map((domainName, index) => (
                <Badge key={`${domainName}-${index}`} variant="outline">
                  {domainName}
                </Badge>
              ))}
              {(webhook.domainIds ?? []).length > 2 && (
                <span className="text-xs text-muted-foreground">
                  +{(webhook.domainIds ?? []).length - 2} more
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Status</span>
        <div className="flex items-center">
          <WebhookStatusBadge status={webhook.status} />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Created</span>
        <span className="text-sm">
          {formatDistanceToNow(webhook.createdAt, { addSuffix: true })}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Signing Secret</span>
        <span className="text-xs text-muted-foreground max-w-[240px]">
          Hidden after creation. Rotate the secret to issue a new one.
        </span>
      </div>
    </div>
  );
}
