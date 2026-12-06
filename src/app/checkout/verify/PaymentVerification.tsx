"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
export default function PaymentVerification({ reference }: { reference: string }) {
  const [status, setStatus] = useState<"checking" | "success" | "failed">("checking");
  const [message, setMessage] = useState("Confirming your payment securely…");
  useEffect(() => {
    if (!reference) { setStatus("failed"); setMessage("We couldn't find a payment reference. Please check your account or contact support."); return; }
    fetch(`/api/paystack/verify?reference=${encodeURIComponent(reference)}`).then(async (res) => {
      const data = await res.json(); if (!res.ok || !data.success) throw new Error(data.error ?? "Payment is not confirmed yet");
      setStatus("success"); setMessage("Your payment has been confirmed. Your order and contribution records have been updated.");
    }).catch((error) => { setStatus("failed"); setMessage(error instanceof Error ? error.message : "We couldn't confirm this payment."); });
  }, [reference]);
  return <div className="mx-auto my-16 max-w-xl bg-cream px-6 py-16 text-center">
    {status === "checking" && <Loader2 className="mx-auto h-12 w-12 animate-spin text-gold" />}{status === "success" && <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />}{status === "failed" && <XCircle className="mx-auto h-12 w-12 text-red-600" />}
    <h1 className="display-type mt-5 text-3xl">{status === "success" ? "Payment confirmed" : status === "failed" ? "Payment not confirmed" : "Verifying payment"}</h1><p className="mt-3 text-sm text-ink/65">{message}</p>
    <div className="mt-7 flex flex-wrap justify-center gap-3"><Link href="/account" className="bg-gold px-5 py-3 text-sm font-semibold text-white hover:bg-ink">My account</Link><Link href="/shop" className="border border-ink/20 px-5 py-3 text-sm font-semibold hover:border-ink">Continue shopping</Link></div>
  </div>;
}
