"use client";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
type Plan = { id: number; total: number; paid_amount: number; daily_amount: number; status: "pending" | "completed"; next_due_date: string | null; paystack_subscription_status: string | null };
export default function PaySmallSmallPlans() {
  const [plans, setPlans] = useState<Plan[]>([]), [loading, setLoading] = useState(true), [paying, setPaying] = useState<number | null>(null), [error, setError] = useState("");
  useEffect(() => { fetch("/api/pay-small-small").then((res) => res.json()).then((data) => setPlans(data.plans ?? [])).finally(() => setLoading(false)); }, []);
  const pay = async (orderId: number) => {
    setError(""); setPaying(orderId);
    try {
      const res = await fetch("/api/pay-small-small/pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId }) });
      const data = await res.json();
      if (!res.ok || !data.authorizationUrl) throw new Error(data.error ?? "Unable to start payment");
      window.location.assign(data.authorizationUrl);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to start payment"); setPaying(null); }
  };
  if (loading) return <p className="mt-8 text-sm text-ink/50">Loading your Pay Small Small plans…</p>;
  if (!plans.length) return null;
  return <section className="mt-10 border-t border-ink/10 pt-8">
    <h2 className="text-xl font-semibold text-ink">My Pay Small Small plans</h2>
    <p className="mt-1 text-sm text-ink/60">Track your progress and automatic daily payments securely managed by Paystack.</p>
    {error && <p className="mt-4 bg-red-500/10 px-4 py-2 text-sm text-red-600">{error}</p>}
    <div className="mt-5 space-y-4">{plans.map((plan) => {
      const remaining = Math.max(0, plan.total - plan.paid_amount), progress = Math.min(100, (plan.paid_amount / plan.total) * 100);
      return <div key={plan.id} className="border border-ink/10 bg-cream p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Order FX-{plan.id}</p><span className={`text-xs font-semibold ${plan.status === "completed" ? "text-green-700" : "text-gold"}`}>{plan.status === "completed" ? "Fully paid" : "In progress"}</span></div>
        <div className="mt-3 h-2 overflow-hidden bg-white"><div className="h-full bg-gold" style={{ width: `${progress}%` }} /></div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><p className="text-ink/60">Paid<strong className="block text-ink">₦{plan.paid_amount.toLocaleString()}</strong></p><p className="text-ink/60">Balance<strong className="block text-ink">₦{remaining.toLocaleString()}</strong></p><p className="text-ink/60">Contribution<strong className="block text-ink">₦{plan.daily_amount.toLocaleString()} per day</strong></p>{plan.next_due_date && <p className="text-ink/60">Next due<strong className="block text-ink">{new Date(plan.next_due_date).toLocaleDateString()}</strong></p>}</div>
        {plan.status !== "completed" && ["pending", "active", "non-renewing"].includes(String(plan.paystack_subscription_status ?? "")) && <p className="mt-4 rounded bg-green-500/10 px-3 py-2 text-sm text-green-800">Automatic daily payments are {plan.paystack_subscription_status === "pending" ? "being activated" : plan.paystack_subscription_status === "non-renewing" ? "scheduled to end" : "active"}. Paystack will charge ₦{plan.daily_amount.toLocaleString()} per day.</p>}\n        {plan.status !== "completed" && !["pending", "active", "non-renewing"].includes(String(plan.paystack_subscription_status ?? "")) && <button onClick={() => pay(plan.id)} disabled={paying === plan.id} className="mt-4 flex w-full items-center justify-center gap-2 bg-gold px-5 py-3 text-sm font-semibold text-white hover:bg-ink disabled:opacity-50">{paying === plan.id ? <><Loader2 className="h-4 w-4 animate-spin" /> Connecting to Paystack…</> : remaining < plan.daily_amount ? `Pay final balance: ₦${remaining.toLocaleString()}` : "Make contribution"}</button>}
      </div>;
    })}</div>
  </section>;
}
