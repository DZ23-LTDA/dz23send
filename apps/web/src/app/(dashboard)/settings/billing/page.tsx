"use client";

import { useState } from "react";
import { Button } from "@usesend/ui/src/button";
import { Card } from "@usesend/ui/src/card";
import { Spinner } from "@usesend/ui/src/spinner";
import { format } from "date-fns";
import { useTeam } from "~/providers/team-context";
import { api } from "~/trpc/react";
import { PlanDetails } from "~/components/payments/PlanDetails";
import { UpgradeButton } from "~/components/payments/UpgradeButton";

export default function SettingsPage() {
  const { currentTeam, currentIsAdmin } = useTeam();
  const manageSessionUrl = api.billing.getManageSessionUrl.useMutation();
  const checkoutMutation = api.billing.createCheckoutSession.useMutation();
  const updateBillingEmailMutation =
    api.billing.updateBillingEmail.useMutation();

  const { data: subscription } = api.billing.getSubscriptionDetails.useQuery();
  const { data: moduleEntitlements } =
    api.billing.getModuleEntitlements.useQuery();
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [billingEmail, setBillingEmail] = useState(
    currentTeam?.billingEmail || "",
  );

  const apiUtils = api.useUtils();

  const onManageClick = async () => {
    const url = await manageSessionUrl.mutateAsync();
    if (url) {
      window.location.href = url;
    }
  };

  const handleEditEmail = () => {
    setBillingEmail(currentTeam?.billingEmail || "");
    setIsEditingEmail(true);
  };

  const handleSaveEmail = async () => {
    try {
      await updateBillingEmailMutation.mutateAsync({ billingEmail });
      await apiUtils.team.getTeams.invalidate();
      setIsEditingEmail(false);
    } catch (error) {
      console.error("Failed to update billing email:", error);
    }
  };

  const purchaseModule = async (module: "SEND" | "FORWARD" | "MAILBOX") => {
    const url = await checkoutMutation.mutateAsync({
      modules: [module],
      idempotencyKey: `checkout-${module.toLowerCase()}-${crypto.randomUUID()}`,
    });
    if (url) window.location.href = url;
  };

  if (!currentIsAdmin) {
    return null;
  }

  if (!currentTeam?.plan) {
    return (
      <div className="flex justify-center items-center h-full">
        <Spinner className="w-4 h-4" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <Card className=" rounded-xl mt-10 p-8 px-8">
        <PlanDetails />
        <div className="mt-4">
          {currentTeam?.plan !== "FREE" ? (
            <Button
              onClick={onManageClick}
              className="mt-4 w-[120px]"
              disabled={manageSessionUrl.isPending}
            >
              {manageSessionUrl.isPending ? (
                <Spinner className="w-4 h-4" />
              ) : (
                "Manage"
              )}
            </Button>
          ) : (
            <UpgradeButton />
          )}
        </div>
      </Card>
      <Card className="rounded-xl p-8">
        <div>
          <h2 className="text-lg font-semibold">Módulos DZ23SEND</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Contrate envio, encaminhamento ou caixas separadamente. Cada módulo
            tem entitlement e cobrança próprios.
          </p>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {(
            [
              ["SEND", "DZ23 Send", "API e SMTP para envio transacional"],
              ["FORWARD", "DZ23 Forward", "MX, aliases e encaminhamento"],
              ["MAILBOX", "DZ23 Mailbox", "Webmail, IMAP e JMAP"],
            ] as const
          ).map(([module, title, description]) => {
            const entitlement = moduleEntitlements?.[module];
            return (
              <div key={module} className="rounded-lg border p-4">
                <div className="font-semibold">{title}</div>
                <div className="mt-1 min-h-10 text-sm text-muted-foreground">
                  {description}
                </div>
                <div className="mt-4 text-xs uppercase tracking-wide text-muted-foreground">
                  {entitlement?.enabled ? "Ativo" : "Não contratado"}
                </div>
                {!entitlement?.enabled && (
                  <Button
                    className="mt-3 w-full"
                    size="sm"
                    disabled={checkoutMutation.isPending}
                    onClick={() => void purchaseModule(module)}
                  >
                    {checkoutMutation.isPending ? (
                      <Spinner className="h-4 w-4" />
                    ) : (
                      "Contratar módulo"
                    )}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </Card>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-8">
        <Card className="p-6">
          <div>
            <div className="text-sm text-muted-foreground">Payment Method</div>
            {subscription ? (
              <div className="mt-2">
                <div className="text-lg font-mono uppercase flex items-center gap-2">
                  {subscription.paymentMethod?.type === "card" ? (
                    <>
                      <span>💳</span>
                      <span className="capitalize">
                        {subscription.paymentMethod.brand || "Card"} ••••{" "}
                        {subscription.paymentMethod.last4 || ""}
                      </span>
                      {subscription.paymentMethod.expMonth &&
                        subscription.paymentMethod.expYear && (
                          <span className="text-sm text-muted-foreground lowercase">
                            (Expires: {subscription.paymentMethod.expMonth}/
                            {subscription.paymentMethod.expYear})
                          </span>
                        )}
                    </>
                  ) : subscription.paymentMethod?.type === "manual" ? (
                    "Manual payment"
                  ) : (
                    "No Payment Method"
                  )}
                </div>
                <div className="text-sm text-muted-foreground mt-1">
                  Next billing date:{" "}
                  {subscription.currentPeriodEnd
                    ? format(
                        new Date(subscription.currentPeriodEnd),
                        "MMM dd, yyyy",
                      )
                    : "N/A"}
                </div>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground mt-2">
                No active subscription
              </div>
            )}
          </div>
        </Card>

        <Card className="p-6">
          <div>
            <div className="text-sm text-muted-foreground">Billing Email</div>
            {isEditingEmail ? (
              <div className="mt-2">
                <div className="flex items-center gap-2">
                  <input
                    type="email"
                    value={billingEmail}
                    onChange={(e) => setBillingEmail(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    placeholder="Enter billing email"
                  />
                  <Button
                    onClick={handleSaveEmail}
                    disabled={updateBillingEmailMutation.isPending}
                    size="sm"
                  >
                    {updateBillingEmailMutation.isPending ? (
                      <Spinner className="w-4 h-4" />
                    ) : (
                      "Save"
                    )}
                  </Button>
                  <Button
                    onClick={() => setIsEditingEmail(false)}
                    variant="outline"
                    size="sm"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-2">
                <div className="flex items-center gap-2">
                  <div className="font-mono">
                    {currentTeam?.billingEmail || "No billing email set"}
                  </div>
                  <Button onClick={handleEditEmail} variant="default" size="sm">
                    Edit
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
