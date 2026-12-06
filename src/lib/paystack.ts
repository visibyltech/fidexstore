import { createHmac, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";

type PaystackData = {
  status?: string;
  amount?: number | string;
  currency?: string;
  reference?: string;
  plan?: string | { plan_code?: string };
};

export async function createPaystackDailyPlan(input: { name: string; amountNaira: number; invoiceLimit: number }) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new Error("PAYSTACK_SECRET_KEY is not configured");
  const amount = Math.round(input.amountNaira * 100);
  if (!Number.isSafeInteger(amount) || amount < 1 || !Number.isInteger(input.invoiceLimit) || input.invoiceLimit < 1) throw new Error("Invalid daily subscription settings");
  const response = await fetch("https://api.paystack.co/plan", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.name,
      amount,
      interval: "daily",
      invoice_limit: input.invoiceLimit,
      currency: "NGN",
      send_invoices: true,
      send_sms: true,
    }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || !result?.data?.plan_code) throw new Error(result?.message ?? "Paystack could not create the daily payment plan");
  return result.data as { plan_code: string; amount: number; interval: string; invoice_limit: number };
}

export async function initializePaystack(input: { email: string; amountNaira: number; reference: string; callbackUrl: string; planCode?: string; metadata?: Record<string, unknown> }) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new Error("PAYSTACK_SECRET_KEY is not configured");
  const amount = Math.round(input.amountNaira * 100);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new Error("Invalid Paystack amount");
  const response = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email, amount, currency: "NGN", reference: input.reference,
      callback_url: input.callbackUrl, ...(input.planCode ? { plan: input.planCode } : {}),
      metadata: input.metadata ?? {},
    }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || !result?.data?.authorization_url) throw new Error(result?.message ?? "Paystack could not initialize this payment");
  return result.data as { authorization_url: string; access_code: string; reference: string };
}

export async function verifyPaystackTransaction(reference: string): Promise<PaystackData> {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new Error("PAYSTACK_SECRET_KEY is not configured");
  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret}` }, cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || !result?.data) throw new Error(result?.message ?? "Unable to verify Paystack payment");
  return result.data as PaystackData;
}

export function verifyPaystackWebhook(rawBody: string, signature: string | null) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret || !signature) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "hex"), b = Buffer.from(signature, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function getPlanCode(plan: PaystackData["plan"]) {
  return typeof plan === "string" ? plan : plan?.plan_code;
}

export async function applyVerifiedPaystackPayment(reference: string, verified: PaystackData) {
  if (verified.status !== "success" || verified.currency !== "NGN") throw new Error("Paystack payment is not successful in NGN");
  const db = getDb(), paymentRef = db.collection("paystack_payments").doc(reference);
  const planCode = getPlanCode(verified.plan);

  await db.runTransaction(async (tx) => {
    const paymentSnap = await tx.get(paymentRef);
    let payment = paymentSnap.data();
    let orderId = payment?.order_id;

    // Subsequent automatic subscription debits have new Paystack references.
    // Match them to the order using the unique Paystack plan code.
    if (!paymentSnap.exists) {
      if (!planCode) throw new Error("Payment reference was not found");
      const orderQuery = db.collection("orders").where("paystack_plan_code", "==", planCode).limit(1);
      const orderMatches = await tx.get(orderQuery);
      if (orderMatches.empty) throw new Error("No order is linked to this Paystack subscription");
      const matchedOrder = orderMatches.docs[0];
      orderId = matchedOrder.id;
      payment = {
        reference,
        order_id: Number(matchedOrder.id),
        amount: Number(verified.amount) / 100,
        kind: "recurring-contribution",
        status: "pending",
      };
      tx.set(paymentRef, { ...payment, created_at: new Date().toISOString() });
    }
    if (payment?.status === "success") return;

    const orderRef = db.collection("orders").doc(String(orderId));
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new Error("Payment order was not found");
    const order = orderSnap.data()!;
    const expectedAmount = Math.round(Number(payment?.amount) * 100);
    if (Number(verified.amount) !== expectedAmount) throw new Error("Paystack amount does not match the expected payment");
    if (order.payment_method === "pay-small-small" && Number(order.paid_amount ?? 0) + Number(payment?.amount) > Number(order.total)) {
      throw new Error("This subscription charge would exceed the remaining order balance");
    }

    const paidAt = new Date().toISOString(), amount = Number(payment?.amount);
    if (payment?.kind === "full") {
      if (order.payment_method !== "paystack" || amount !== Number(order.total)) throw new Error("Full payment does not match this order");
      tx.update(orderRef, { status: "completed", paid_amount: Number(order.total), paystack_status: "success", paid_at: paidAt });
    } else {
      if (order.payment_method !== "pay-small-small") throw new Error("This is not a Pay Small Small order");
      const paid = Number(order.paid_amount ?? 0) + amount, complete = paid >= Number(order.total);
      tx.update(orderRef, {
        paid_amount: paid,
        status: complete ? "completed" : "pending",
        next_due_date: null,
        last_payment_at: paidAt,
        paystack_subscription_status: complete ? "complete" : (order.paystack_subscription_status ?? "active"),
      });
    }
    tx.update(paymentRef, { status: "success", paid_at: paidAt, paystack_transaction_id: verified.reference ?? reference });
  });
  return { ok: true };
}

export async function updatePaystackSubscriptionStatus(planCode: string, status: string, subscriptionCode?: string) {
  if (!planCode) return;
  const db = getDb();
  const snapshot = await db.collection("orders").where("paystack_plan_code", "==", planCode).limit(1).get();
  if (snapshot.empty) return;
  await snapshot.docs[0].ref.update({
    paystack_subscription_status: status,
    ...(subscriptionCode ? { paystack_subscription_code: subscriptionCode } : {}),
  });
}
