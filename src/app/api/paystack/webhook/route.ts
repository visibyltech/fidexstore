import { NextRequest, NextResponse } from "next/server";
import { applyVerifiedPaystackPayment, updatePaystackSubscriptionStatus, verifyPaystackTransaction, verifyPaystackWebhook } from "@/lib/paystack";

type WebhookEvent = {
  event?: string;
  data?: {
    reference?: string;
    subscription_code?: string;
    subscription?: { subscription_code?: string; status?: string; plan?: string | { plan_code?: string } };
    plan?: string | { plan_code?: string };
  };
};

function planCodeOf(value: WebhookEvent["data"] extends infer T ? any : never): string | undefined {
  if (typeof value === "string") return value;
  return value?.plan_code;
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!verifyPaystackWebhook(rawBody, request.headers.get("paystack-signature") ?? request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }
  let event: WebhookEvent;
  try { event = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 }); }

  try {
    if (event.event === "charge.success" && event.data?.reference) {
      const verified = await verifyPaystackTransaction(event.data.reference);
      if (verified.status === "success") await applyVerifiedPaystackPayment(event.data.reference, verified);
    }

    const data = event.data;
    const planCode = planCodeOf(data?.plan) ?? planCodeOf(data?.subscription?.plan);
    const subscriptionCode = data?.subscription_code ?? data?.subscription?.subscription_code;
    if (planCode && event.event === "subscription.create") {
      await updatePaystackSubscriptionStatus(planCode, "active", subscriptionCode);
    } else if (planCode && event.event === "subscription.not_renew") {
      await updatePaystackSubscriptionStatus(planCode, "non-renewing", subscriptionCode);
    } else if (planCode && event.event === "subscription.disable") {
      await updatePaystackSubscriptionStatus(planCode, "complete", subscriptionCode);
    } else if (planCode && event.event === "invoice.payment_failed") {
      await updatePaystackSubscriptionStatus(planCode, "attention", subscriptionCode);
    }
  } catch (error) {
    console.error("Paystack webhook processing failed", error);
    return NextResponse.json({ error: "Payment processing failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
