import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const apiKey = process.env.RESEND_API_KEY, from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return NextResponse.json({ error: "RESEND_API_KEY and RESEND_FROM_EMAIL must be configured to send reminders" }, { status: 503 });
  const now = new Date(), today = now.toISOString().slice(0, 10);
  const snapshot = await getDb().collection("orders").where("payment_method", "==", "pay-small-small").where("status", "==", "pending").get();
  let sent = 0, failed = 0;
  for (const doc of snapshot.docs) {
    const order = doc.data();
    if (!order.next_due_date || new Date(order.next_due_date).getTime() > now.getTime() || order.last_reminder_date === today) continue;
    const remaining = Math.max(0, Number(order.total) - Number(order.paid_amount ?? 0)), due = Math.min(Number(order.daily_amount), remaining);
    if (due < 1) continue;
    const name = String(order.full_name ?? "Customer").replace(/[&<>"]/g, "");
    const response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({
      from, to: [order.email], subject: "Your Fidex Pay Small Small contribution is due",
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#222"><h2>Hello ${name},</h2><p>This is a friendly reminder to continue your Fidex Pay Small Small plan.</p><p>Your scheduled contribution is <strong>₦${due.toLocaleString("en-NG")}</strong>.</p><p>Outstanding balance: <strong>₦${remaining.toLocaleString("en-NG")}</strong>.</p><p><a href="https://www.fidexstore.com.ng/account" style="display:inline-block;background:#b68a38;color:#fff;padding:12px 20px;text-decoration:none">Make your contribution</a></p><p>Thank you for shopping with Fidex.</p></div>`,
    }) });
    if (response.ok) { await doc.ref.update({ last_reminder_date: today }); sent++; } else failed++;
  }
  return NextResponse.json({ sent, failed });
}
