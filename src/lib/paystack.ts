import { createHmac, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
type PaystackData = { status?: string; amount?: number | string; currency?: string; reference?: string };
export async function initializePaystack(input: { email: string; amountNaira: number; reference: string; callbackUrl: string; metadata?: Record<string, unknown> }) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new Error("PAYSTACK_SECRET_KEY is not configured");
  const amount = Math.round(input.amountNaira * 100);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new Error("Invalid Paystack amount");
  const response = await fetch("https://api.paystack.co/transaction/initialize", { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify({ email: input.email, amount, currency: "NGN", reference: input.reference, callback_url: input.callbackUrl, metadata: input.metadata ?? {} }) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.status || !result?.data?.authorization_url) throw new Error(result?.message ?? "Paystack could not initialize this payment");
  return result.data as { authorization_url: string; access_code: string; reference: string };
}
export async function verifyPaystackTransaction(reference: string): Promise<PaystackData> {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new Error("PAYSTACK_SECRET_KEY is not configured");
  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${secret}` }, cache: "no-store" });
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
export async function applyVerifiedPaystackPayment(reference: string, verified: PaystackData) {
  if (verified.status !== "success" || verified.currency !== "NGN") throw new Error("Paystack payment is not successful in NGN");
  const db = getDb(), paymentRef = db.collection("paystack_payments").doc(reference);
  await db.runTransaction(async (tx) => {
    const paymentSnap = await tx.get(paymentRef);
    if (!paymentSnap.exists) throw new Error("Payment reference was not found");
    const payment = paymentSnap.data()!;
    if (payment.status === "success") return;
    const orderRef = db.collection("orders").doc(String(payment.order_id));
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw new Error("Payment order was not found");
    const order = orderSnap.data()!;
    if (Number(verified.amount) !== Math.round(Number(payment.amount) * 100)) throw new Error("Paystack amount does not match the expected payment");
    const now = new Date(), tomorrow = new Date(now);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    tomorrow.setUTCHours(7, 0, 0, 0);
    const paidAt = now.toISOString(), amount = Number(payment.amount);
    if (payment.kind === "full") {
      if (order.payment_method !== "paystack" || amount !== Number(order.total)) throw new Error("Full payment does not match this order");
      tx.update(orderRef, { status: "completed", paid_amount: Number(order.total), paystack_status: "success", paid_at: paidAt });
    } else {
      if (order.payment_method !== "pay-small-small") throw new Error("This is not a Pay Small Small order");
      const paid = Number(order.paid_amount ?? 0) + amount, complete = paid >= Number(order.total);
      tx.update(orderRef, { paid_amount: paid, status: complete ? "completed" : "pending", next_due_date: complete ? null : tomorrow.toISOString(), last_reminder_date: null, last_payment_at: paidAt });
    }
    tx.update(paymentRef, { status: "success", paid_at: paidAt, paystack_transaction_id: verified.reference ?? reference });
  });
  return { ok: true };
}
