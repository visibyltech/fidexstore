import { ArrowRight } from "lucide-react";
export type PaymentMethod = "paystack" | "pay-small-small" | "klump";
const methods: { id: PaymentMethod; title: string; subtitle: string }[] = [
  { id: "paystack", title: "Pay once with Paystack", subtitle: "Pay the full amount securely through Paystack." },
  { id: "pay-small-small", title: "Pay Small Small", subtitle: "Spread your payment into manageable contributions from ₦500 per day." },
  { id: "klump", title: "Buy Now, Pay Later", subtitle: "Apply for flexible payment options through Klump." },
];
type Props = { selected: PaymentMethod; onSelect: (method: PaymentMethod) => void; onBack: () => void; onContinue: () => void };
export default function PaymentMethodStep({ selected, onSelect, onBack, onContinue }: Props) {
  return <div className="flex-1"><fieldset><legend className="display-type text-3xl">How would you like to pay?</legend><div className="mt-6 border-t border-ink/10">{methods.map((method) => { const active = selected === method.id; return <label key={method.id} className={`flex cursor-pointer items-start gap-4 border-b border-ink/10 px-2 py-5 transition ${active ? "bg-cream" : "hover:bg-cream/50"}`}><input type="radio" name="payment-method" checked={active} onChange={() => onSelect(method.id)} className="mt-1 accent-gold" /><span><span className="block text-base font-semibold">{method.title}</span><span className="mt-1 block text-sm text-ink/60">{method.subtitle}</span></span></label>; })}</div></fieldset><div className="mt-6 flex gap-3"><button onClick={onBack} className="border border-ink/20 px-6 py-3 text-sm font-semibold hover:border-ink">Back</button><button onClick={onContinue} className="flex flex-1 items-center justify-center gap-2 bg-gold px-6 py-3 text-sm font-semibold text-white hover:bg-ink">Review order <ArrowRight className="h-4 w-4" /></button></div></div>;
}
