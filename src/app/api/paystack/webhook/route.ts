import { NextRequest, NextResponse } from "next/server";
import { applyVerifiedPaystackPayment, verifyPaystackTransaction, verifyPaystackWebhook } from "@/lib/paystack";
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!verifyPaystackWebhook(rawBody, request.headers.get("paystack-signature") ?? request.headers.get("x-paystack-signature"))) return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  let event: { event?: string; data?: { reference?: string } };
  try { event = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 }); }
  if (event.event === "charge.success" && event.data?.reference) {
    try { const verified = await verifyPaystackTransaction(event.data.reference); if (verified.status === "success") await applyVerifiedPaystackPayment(event.data.reference, verified); }
    catch (error) { console.error("Paystack webhook processing failed", error); return NextResponse.json({ error: "Payment processing failed" }, { status: 500 }); }
  }
  return NextResponse.json({ received: true });
}
