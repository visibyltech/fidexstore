import { NextRequest, NextResponse } from "next/server";
import { applyVerifiedPaystackPayment, verifyPaystackTransaction } from "@/lib/paystack";
export async function GET(request: NextRequest) {
  const reference = request.nextUrl.searchParams.get("reference")?.trim();
  if (!reference) return NextResponse.json({ error: "Missing payment reference" }, { status: 400 });
  try {
    const verified = await verifyPaystackTransaction(reference);
    if (verified.status !== "success") return NextResponse.json({ success: false, status: verified.status ?? "pending" }, { status: 402 });
    await applyVerifiedPaystackPayment(reference, verified);
    return NextResponse.json({ success: true, status: "success" });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Payment verification failed" }, { status: 400 }); }
}
