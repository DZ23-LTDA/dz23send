import Stripe from "stripe";
import { ProductModule } from "@prisma/client";
import { env } from "~/env";
import { db } from "../db";
import { sendSubscriptionConfirmationEmail } from "../mailer";
import { TeamService } from "../service/team-service";
import { logger } from "../logger/log";
import { resolveEnabledModules } from "./module-entitlements";
import { getCurrentCatalog } from "./plan-catalog";
import { deriveBillingLifecycle } from "./billing-lifecycle";

export function getStripe() {
  if (!env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }

  return new Stripe(env.STRIPE_SECRET_KEY);
}

async function createCustomerForTeam(teamId: number) {
  const stripe = getStripe();
  const customer = await stripe.customers.create({ metadata: { teamId } });

  await TeamService.updateTeam(teamId, {
    billingEmail: customer.email,
    stripeCustomerId: customer.id,
  });

  return customer;
}

export async function createCheckoutSessionForTeam(
  teamId: number,
  requestedModules: ProductModule[] = [ProductModule.SEND],
) {
  const team = await db.team.findUnique({
    where: { id: teamId },
  });

  if (!team) {
    throw new Error("Team not found");
  }

  if (team.isActive && team.plan !== "FREE") {
    throw new Error("Team is already active");
  }

  const modules = [...new Set(requestedModules)];
  if (modules.length === 0) throw new Error("At least one module is required");

  const modulePrices: Record<ProductModule, string | undefined> = {
    [ProductModule.SEND]: env.STRIPE_SEND_PRICE_ID ?? env.STRIPE_BASIC_PRICE_ID,
    [ProductModule.FORWARD]: env.STRIPE_FORWARD_PRICE_ID,
    [ProductModule.MAILBOX]: env.STRIPE_MAILBOX_PRICE_ID,
  };
  const lineItems = modules.map((module) => {
    const price = modulePrices[module];
    if (!price) throw new Error(`Stripe price is not configured for ${module}`);
    return { price, quantity: 1 };
  });

  if (modules.includes(ProductModule.SEND)) {
    if (!env.STRIPE_BASIC_USAGE_PRICE_ID) {
      throw new Error("Stripe Send usage price is not set");
    }
    lineItems.push({ price: env.STRIPE_BASIC_USAGE_PRICE_ID, quantity: 1 });
  }

  // Validate the complete purchase before creating any Stripe-side customer
  // or checkout state. A misconfigured catalog must fail closed without a
  // partial external side effect.
  const stripe = getStripe();
  let customerId = team.stripeCustomerId;

  if (!customerId) {
    const customer = await createCustomerForTeam(teamId);
    customerId = customer.id;
  }

  if (!customerId) {
    throw new Error("Stripe customer is not set");
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: lineItems,
    success_url: `${env.NEXTAUTH_URL}/payments?success=true&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.NEXTAUTH_URL}/settings/billing`,
    metadata: {
      teamId,
      modules: modules.join(","),
    },
    client_reference_id: teamId.toString(),
  });

  return session;
}

function getPlanFromPriceIds(priceIds: string[]) {
  if (
    (env.STRIPE_BASIC_PRICE_ID &&
      priceIds.includes(env.STRIPE_BASIC_PRICE_ID)) ||
    (env.STRIPE_LEGACY_BASIC_PRICE_ID &&
      priceIds.includes(env.STRIPE_LEGACY_BASIC_PRICE_ID))
  ) {
    return "BASIC";
  }

  return "FREE";
}

export async function getManageSessionUrl(teamId: number) {
  const team = await db.team.findUnique({
    where: { id: teamId },
  });

  if (!team) {
    throw new Error("Team not found");
  }

  if (!team.stripeCustomerId) {
    throw new Error("Team has no Stripe customer ID");
  }

  const stripe = getStripe();

  const subscriptions = await stripe.billingPortal.sessions.create({
    customer: team.stripeCustomerId,
    return_url: `${env.NEXTAUTH_URL}`,
  });

  return subscriptions.url;
}

export async function syncStripeData(customerId: string) {
  const stripe = getStripe();

  const team = await db.team.findUnique({
    where: { stripeCustomerId: customerId },
  });

  if (!team) {
    return;
  }

  const wasPaid = team.isActive && team.plan !== "FREE";

  const subscriptions = await stripe.subscriptions.list({
    customer: customerId,
    limit: 1,
    status: "all",
    expand: ["data.default_payment_method"],
  });

  const subscription = subscriptions.data[0];

  if (!subscription) {
    return;
  }

  if (!subscription.items.data[0]) {
    return;
  }

  const priceIds = subscription.items.data
    .map((item) => item.price?.id)
    .filter((id): id is string => Boolean(id));

  const nextPlan = getPlanFromPriceIds(priceIds);
  const lifecycle = deriveBillingLifecycle({
    status: subscription.status,
    currentPeriodEnd: new Date(subscription.items.data[0]?.current_period_end * 1000),
  });
  const isEntitled = lifecycle.entitled;
  const isNowPaid = subscription.status === "active" && nextPlan !== "FREE";
  const currentCatalog = await getCurrentCatalog();
  const shouldSendSubscriptionConfirmation = !wasPaid && isNowPaid;
  const modulePrices = {
    [ProductModule.SEND]:
      env.STRIPE_SEND_PRICE_ID ?? env.STRIPE_BASIC_PRICE_ID,
    [ProductModule.FORWARD]: env.STRIPE_FORWARD_PRICE_ID,
    [ProductModule.MAILBOX]: env.STRIPE_MAILBOX_PRICE_ID,
  };
  const enabledModules = resolveEnabledModules(
    priceIds,
    isEntitled,
    modulePrices,
  );

  await db.subscription.upsert({
    where: { id: subscription.id },
    update: {
      status: subscription.status,
      priceId: subscription.items.data[0]?.price?.id || "",
      priceIds: priceIds,
      currentPeriodEnd: new Date(
        subscription.items.data[0]?.current_period_end * 1000,
      ),
      currentPeriodStart: new Date(
        subscription.items.data[0]?.current_period_start * 1000,
      ),
      cancelAtPeriodEnd: subscription.cancel_at
        ? new Date(subscription.cancel_at * 1000)
        : null,
      paymentMethod: JSON.stringify(subscription.default_payment_method),
      teamId: team.id,
    },
    create: {
      id: subscription.id,
      status: subscription.status,
      priceId: subscription.items.data[0]?.price?.id || "",
      priceIds: priceIds,
      currentPeriodEnd: new Date(
        subscription.items.data[0]?.current_period_end * 1000,
      ),
      currentPeriodStart: new Date(
        subscription.items.data[0]?.current_period_start * 1000,
      ),
      cancelAtPeriodEnd: subscription.cancel_at
        ? new Date(subscription.cancel_at * 1000)
        : null,
      paymentMethod: JSON.stringify(subscription.default_payment_method),
      teamId: team.id,
      catalogVersionId: currentCatalog?.id,
    },
  });

  await TeamService.updateTeam(team.id, {
    plan: subscription.status === "canceled" ? "FREE" : nextPlan,
    isActive: isEntitled,
  });

  await db.$transaction(
    Object.values(ProductModule).map((module) =>
      db.teamModuleEntitlement.upsert({
        where: { teamId_module: { teamId: team.id, module } },
        update: {
          enabled: enabledModules.has(module),
          stripePriceId: modulePrices[module] ?? null,
        },
        create: {
          teamId: team.id,
          module,
          enabled: enabledModules.has(module),
          stripePriceId: modulePrices[module] ?? null,
        },
      }),
    ),
  );

  if (shouldSendSubscriptionConfirmation) {
    try {
      const teamUsers = await TeamService.getTeamUsers(team.id);
      await Promise.all(
        teamUsers
          .map((tu) => tu.user?.email)
          .filter((email): email is string => Boolean(email))
          .map((email) => sendSubscriptionConfirmationEmail(email)),
      );
    } catch (err) {
      logger.error(
        { err, teamId: team.id },
        "[Billing]: Failed sending subscription confirmation email",
      );
    }
  }
}
