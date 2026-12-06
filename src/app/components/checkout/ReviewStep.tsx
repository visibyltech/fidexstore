"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { PaymentMethod } from "./PaymentMethodStep";
import { CartItem } from "../../context/CartContext";
import { DeliveryDetails } from "./DeliveryForm";
type Props = { paymentMethod: PaymentMethod; items: CartItem[]; delivery: DeliveryDetails; deliveryFee: number; subtotal: number; total: number; onBack: () => void; onPlaceOrder: (orderNumber: string) => void };
const OPTIONS = [500, 1000, 2000, 5000, 10000];
export default function ReviewStep({ paymentMethod, items, delivery, deliveryFee, subtotal, total, onBack, onPlaceOrder }: Props) {
  const [terms, setTerms] = useState(false), [privacy, setPrivacy] = useState(false), [recurringConsent, setRecurringConsent] = useState(false);
  const [dailyAmount, setDailyAmount] = useState(500), [customMode, setCustomMode] = useState(false), [customAmount, setCustomAmount] = useState("");
  const [klumpStatus, setKlumpStatus] = useState<"idle" | "verifying" | "failed" | "not-configured">("idle");
  const [submitting, setSubmitting] = useState(false), [error, setError] = useState("");
  const contribution = customMode ? Number(customAmount) : dailyAmount;
  const validContribution = Number.isSafeInteger(contribution) && contribution >= 500;
  const effectiveDailyAmount = validContribution ? Math.min(contribution, total) : 0;\n  const estimatedDays = validContribution ? Math.ceil(total / effectiveDailyAmount) : 0;

  const submitOrder = async (klumpReference?: string) => {
    const form = new FormData();
    form.set("paymentMethod", paymentMethod); form.set("fullName", delivery.fullName); form.set("email", delivery.email);
    form.set("phone", delivery.phone); form.set("address", delivery.address); form.set("city", delivery.city);
    form.set("items", JSON.stringify(items.map((item) => ({ id: item.id, qty: item.qty })))); form.set("expectedTotal", String(total));
    if (paymentMethod === "pay-small-small") form.set("dailyAmount", String(effectiveDailyAmount));
    if (klumpReference) form.set("klumpReference", klumpReference);
    try { const res = await fetch("/api/orders", { method: "POST", body: form }); const data = await res.json(); if (!res.ok) return { error: data.error ?? "Failed to place order" }; return data; }
    catch { return { error: "Failed to place order. Check your connection and try again." }; }
  };

  const handleKlump = () => {
    const publicKey = process.env.NEXT_PUBLIC_KLUMP_PUBLIC_KEY;
    if (!publicKey) { setKlumpStatus("not-configured"); return; }
    if (typeof Klump === "undefined") { setKlumpStatus("failed"); return; }
    const reference = `FX-${Date.now()}`, [firstName, ...rest] = delivery.fullName.trim().split(" "), lastName = rest.join(" ") || firstName;
    const origin = window.location.origin;
    new Klump({ publicKey, data: { amount: subtotal + deliveryFee, shipping_fee: deliveryFee, currency: "NGN", first_name: firstName, last_name: lastName, email: delivery.email, phone: delivery.phone, merchant_reference: reference, items: items.map((item) => ({ name: item.name, unit_price: item.price, quantity: item.qty, image_url: `${origin}${item.image}` })) },
      onSuccess: async (data) => { setKlumpStatus("verifying"); try { const res = await fetch(`/api/klump/verify?reference=${encodeURIComponent(data.reference ?? reference)}`); const result = await res.json(); if (result?.data?.status !== "successful") { setKlumpStatus("failed"); return; } const outcome = await submitOrder(data.reference ?? reference); if (outcome.error) { setError(outcome.error); setKlumpStatus("failed"); } else onPlaceOrder(outcome.order.orderNumber); } catch { setKlumpStatus("failed"); } },
      onError: () => setKlumpStatus("failed"), onLoad: () => {}, onOpen: () => {}, onClose: () => {},
    });
  };

  const placeOrder = async () => {
    setError("");
    if (paymentMethod === "pay-small-small" && !validContribution) { setError("Choose a daily contribution of at least ₦500."); return; }\n    if (paymentMethod === "pay-small-small" && !recurringConsent) { setError("Please authorize the daily automatic Paystack payments to continue."); return; }
    if (paymentMethod === "klump") { handleKlump(); return; }
    setSubmitting(true); const outcome = await submitOrder(); setSubmitting(false);
    if (outcome.error) setError(outcome.error);
    else if (outcome.authorizationUrl) window.location.assign(outcome.authorizationUrl);
  };

  return <div className="flex-1">
    <h2 className="display-type text-3xl">Review and pay</h2>
    {paymentMethod === "paystack" && <div className="mt-6 border-t border-ink/15 pt-6"><h3 className="text-lg font-semibold">Secure payment with Paystack</h3><p className="mt-2 text-sm text-ink/70">You will be redirected to Paystack to pay the full amount of <strong className="text-ink">₦{total.toLocaleString()}</strong>. Your order is confirmed only after Paystack verifies the payment.</p><p className="mt-3 text-xs text-ink/50">Available payment channels will appear on Paystack's secure checkout.</p></div>}
    {paymentMethod === "pay-small-small" && <div className="mt-6 border-t border-ink/15 pt-6"><h3 className="text-lg font-semibold">Build your Pay Small Small plan</h3><p className="mt-2 text-sm text-ink/70">Choose the amount Paystack will automatically charge each day. Start from ₦500 per day.</p><label htmlFor="daily-contribution" className="mt-5 block text-sm font-medium">Daily contribution amount</label><select id="daily-contribution" value={customMode ? "custom" : dailyAmount} onChange={(e) => { setCustomMode(e.target.value === "custom"); setCustomAmount(""); if (e.target.value !== "custom") setDailyAmount(Number(e.target.value)); }} className="mt-2 w-full border border-ink/20 bg-white px-4 py-3 text-sm">{OPTIONS.map((amount) => <option key={amount} value={amount}>₦{amount.toLocaleString()} per day</option>)}<option value="custom">Enter another amount</option></select>{customMode && <label className="mt-3 block text-sm">Custom daily amount<input type="number" min={500} step={100} value={customAmount} onChange={(e) => setCustomAmount(e.target.value)} placeholder="Enter at least ₦500" className="mt-2 w-full border border-ink/20 bg-white px-4 py-3 text-sm" /></label>}<div className="mt-4 space-y-2 bg-cream p-4 text-sm"><div className="flex justify-between"><span>Order total</span><strong>₦{total.toLocaleString()}</strong></div><div className="flex justify-between"><span>Daily contribution</span><strong>₦{validContribution ? effectiveDailyAmount.toLocaleString() : "—"}</strong></div><div className="flex justify-between border-t border-ink/10 pt-2"><span className="font-semibold">Estimated duration</span><strong className="text-gold">{estimatedDays ? `About ${estimatedDays} days` : "—"}</strong></div></div><p className="mt-3 text-xs text-ink/55">Your first payment is made now. After you authorize the recurring payment, Paystack automatically charges your selected amount each day using your card or an eligible Nigerian Direct Debit account. Paystack manages the subscription billing and notifications. If the final balance is smaller than your daily amount, that remainder must be paid separately.</p></div>}
    {paymentMethod === "klump" && <div className="mt-6 border-t border-ink/15 pt-6 text-sm text-ink/70"><h3 className="text-lg font-semibold text-ink">Buy Now, Pay Later with Klump</h3><p className="mt-2">Continue to Klump's secure checkout for <strong className="text-ink">₦{total.toLocaleString()}</strong>. Klump's existing approval and payment process remains unchanged.</p>{klumpStatus === "verifying" && <p className="mt-3 flex items-center gap-2 text-gold"><Loader2 className="h-4 w-4 animate-spin" /> Verifying your payment…</p>}{klumpStatus === "not-configured" && <p className="mt-3 text-red-600">Klump payments aren't set up on this store. Please contact support.</p>}{klumpStatus === "failed" && <p className="mt-3 text-red-600">We couldn't confirm this payment. Please try again or contact support.</p>}</div>}
    {error && <p className="mt-4 bg-red-500/10 px-4 py-2 text-sm text-red-600">{error}</p>}
    <div className="mt-6 space-y-3">{paymentMethod === "pay-small-small" && <label className="flex cursor-pointer items-start gap-2 text-sm text-ink/70"><input type="checkbox" checked={recurringConsent} onChange={(e) => setRecurringConsent(e.target.checked)} className="mt-0.5 accent-gold" />I authorize Fidex Store and Paystack to automatically debit ₦{effectiveDailyAmount.toLocaleString()} from my selected payment method every day until the subscription payment limit is reached. I understand that any remaining balance smaller than this amount may require a final separate payment.</label>}<label className="flex cursor-pointer items-start gap-2 text-sm text-ink/70"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 accent-gold" />I accept the <span className="font-semibold text-ink">Terms & Conditions</span>, including the No-Return & No-Refund policy.</label><label className="flex cursor-pointer items-start gap-2 text-sm text-ink/70"><input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} className="mt-0.5 accent-gold" />I accept the <span className="font-semibold text-ink">Privacy Policy</span> and consent to data processing under Nigerian NDPR.</label></div>
    <div className="mt-6 flex gap-3"><button onClick={onBack} className="bg-ink/10 px-6 py-3 text-sm font-semibold">Back</button><button onClick={placeOrder} disabled={!terms || !privacy || submitting || klumpStatus === "verifying" || (paymentMethod === "pay-small-small" && (!validContribution || !recurringConsent))} className="flex flex-1 items-center justify-center gap-2 bg-gold px-6 py-3 text-sm font-semibold text-white hover:bg-ink disabled:cursor-not-allowed disabled:opacity-40">{submitting ? "Connecting to Paystack…" : paymentMethod === "klump" ? `Continue to Klump: ₦${total.toLocaleString()}` : `Continue: ₦${(paymentMethod === "pay-small-small" ? contribution : total).toLocaleString()}`}</button></div>
  </div>;
}
