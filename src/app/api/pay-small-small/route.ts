import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth";
export async function GET(request: NextRequest) {
  const { user, response } = await requireUser(request);
  if (!user) return response;
  const snapshot = await getDb().collection("orders").where("user_id", "==", user.id).where("payment_method", "==", "pay-small-small").get();
  const plans = snapshot.docs.map((doc) => { const o = doc.data(); return { id: o.id, total: o.total, paid_amount: o.paid_amount ?? 0, daily_amount: o.daily_amount, status: o.status, next_due_date: o.next_due_date ?? null, paystack_subscription_status: o.paystack_subscription_status ?? null }; }).sort((a, b) => b.id - a.id);
  return NextResponse.json({ plans });
}
