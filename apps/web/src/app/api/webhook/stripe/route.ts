import { headers } from "next/headers";
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { env } from "~/env";
import { safeErrorDetails } from "~/server/observability/safe-error";
import { getStripe, syncStripeData } from "~/server/billing/payments";
import {
  claimStripeEvent,
  completeStripeEvent,
  failStripeEvent,
} from "~/server/billing/stripe-event-service";

const allowedEvents: Stripe.Event.Type[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.pending_update_applied",
  "customer.subscription.pending_update_expired",
  "customer.subscription.trial_will_end",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
  "invoice.upcoming",
  "invoice.marked_uncollectible",
  "invoice.payment_succeeded",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "payment_intent.canceled",
  "charge.refunded",
];

function extractBillingEvent(event: Stripe.Event) {
  if (
    event.type !== "invoice.paid" &&
    event.type !== "invoice.payment_succeeded" &&
    event.type !== "checkout.session.completed" &&
    event.type !== "payment_intent.succeeded"
  ) {
    return undefined;
  }

  const object = event.data.object as unknown as Record<string, unknown>;
  const amountKey =
    event.type === "checkout.session.completed"
      ? "amount_total"
      : event.type === "payment_intent.succeeded"
        ? "amount_received"
        : "amount_paid";
  const amount = object[amountKey];
  const sourceId = object.id;
  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    typeof sourceId !== "string" ||
    sourceId.length === 0
  ) {
    return undefined;
  }

  return {
    eventId: event.id,
    eventType: event.type,
    sourceId,
    amountCents: amount,
    currency: typeof object.currency === "string" ? object.currency : "BRL",
  };
}

export async function POST(req: Request) {
  const body = await req.text();
  const signature = (await headers()).get("Stripe-Signature");

  if (!signature) {
    console.error("No signature");
    return new NextResponse("No signature", { status: 400 });
  }

  if (!env.STRIPE_WEBHOOK_SECRET) {
    console.error("No webhook secret");
    return new NextResponse("No webhook secret", { status: 400 });
  }

  const stripe = getStripe();

  try {
    const event = stripe.webhooks.constructEvent(
      body,
      signature,
      env.STRIPE_WEBHOOK_SECRET,
    );

    if (!allowedEvents.includes(event.type)) {
      return new NextResponse("OK", { status: 200 });
    }

    if (typeof event.id !== "string" || event.id.length === 0) {
      throw new Error("Stripe event id is missing");
    }

    // All the events I track have a customerId
    const { customer: customerId } = event?.data?.object as {
      customer: string; // Sadly TypeScript does not know this
    };

    // This helps make it typesafe and also lets me know if my assumption is wrong
    if (typeof customerId !== "string") {
      throw new Error(
        `[STRIPE HOOK][CANCER] ID isn't string.\nEvent type: ${event.type}`,
      );
    }

    const providerCreatedAt =
      typeof event.created === "number"
        ? new Date(event.created * 1000)
        : undefined;
    const claimed = await claimStripeEvent({
      eventId: event.id,
      eventType: event.type,
      customerId,
      ...(providerCreatedAt ? { providerCreatedAt } : {}),
    });
    if (!claimed) {
      return new NextResponse("OK", { status: 200 });
    }

    try {
      const billingEvent = extractBillingEvent(event);
      if (event.type === "charge.refunded") {
        const refund = event.data.object as Stripe.Charge;
        if (
          typeof refund.id !== "string" ||
          !Number.isSafeInteger(refund.amount_refunded) ||
          refund.amount_refunded < 0 ||
          typeof refund.currency !== "string"
        ) {
          throw new Error("Stripe refund payload is invalid");
        }
        await syncStripeData(customerId, undefined, {
          refunded: true,
          revoked: true,
          refund: {
            refundId: event.id,
            sourceId: refund.id,
            amountCents: refund.amount_refunded,
            currency: refund.currency,
          },
        });
      } else if (billingEvent) {
        if (event.type === "customer.subscription.deleted") {
          await syncStripeData(customerId, billingEvent, { revoked: true });
        } else {
          await syncStripeData(customerId, billingEvent);
        }
      } else {
        if (event.type === "customer.subscription.deleted") {
          await syncStripeData(customerId, undefined, { revoked: true });
        } else {
          await syncStripeData(customerId);
        }
      }
      await completeStripeEvent(event.id);
    } catch (error) {
      await failStripeEvent(event.id, error);
      throw error;
    }

    return new NextResponse("OK", { status: 200 });
  } catch (err) {
    console.error("Error processing webhook:", safeErrorDetails(err));
    return new NextResponse("Webhook error", { status: 400 });
  }
}
