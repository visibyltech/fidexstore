import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { initializePaystack } from "@/lib/paystack";
export async function POST(request: NextRequest) {
  const { user, response } = await requireUser(request);
  if (!user) return response;
  const body = await request.json().catch(() => null), orderId = Number(body?.orderId);
  if (!Number.isInteger(orderId)) return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  const db = getDb(), orderRef = db.collection("orders").doc(String(orderId)), snap = await orderRef.get(), order = snap.data();
  if (!order || order.user_id !== user.id || order.payment_method !== "pay-small-small") return NextResponse.json({ error: "Pay Small Small plan not found" }, { status: 404 });
  if (order.status === "completed") return NextResponse.json({ error: "This plan is already fully paid" }, { status: 409 });\n  if (["pending", "active", "non-renewing"].includes(String(order.paystack_subscription_status ?? ""))) return NextResponse.json({ error: "Automatic daily payments are currently active. You can make a separate payment after the Paystack subscription ends or needs attention." }, { status: 409 });
  const remaining = Math.max(0, Number(order.total) - Number(order.paid_amount ?? 0)), amount = Math.min(Number(order.daily_amount), remaining);
  if (amount < 1) return NextResponse.json({ error: "No outstanding balance" }, { status: 409 });
  const reference = `FIDEX-PSM-${orderId}-${Date.now()}`;
  try {
    const initialized = await initializePaystack({ email: order.email, amountNaira: amount, reference, callbackUrl: `${request.nextUrl.origin}/checkout/verify`, metadata: { order_id: orderId, payment_type: "pay-small-small-contribution" } });
    await db.collection("paystack_payments").doc(reference).set({ reference, order_id: orderId, user_id: user.id, amount, kind: "contribution", status: "pending", created_at: new Date().toISOString() });
    return NextResponse.json({ authorizationUrl: initialized.authorization_url });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start payment" }, { status: 502 }); }
}
