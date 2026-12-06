import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { getDb, nextId } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { DELIVERY_FEE } from "@/lib/pricing";
import { verifyKlumpTransaction } from "@/lib/klump";
import { createPaystackDailyPlan, initializePaystack } from "@/lib/paystack";

const PAYMENT_METHODS = ["paystack", "pay-small-small", "klump"];
const MAX_QTY_PER_ITEM = 50;
type OrderItemInput = { id?: unknown; qty?: unknown; size?: unknown };
const badRequest = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  const limited = rateLimit(request, "orders", { limit: 10, windowMs: 10 * 60_000 });
  if (limited) return limited;
  const { user: sessionUser, response } = await requireUser(request);
  if (!sessionUser) return response;

  const formData = await request.formData();
  const paymentMethod = String(formData.get("paymentMethod") ?? "");
  if (!PAYMENT_METHODS.includes(paymentMethod)) return badRequest("Invalid payment method");
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  if (!fullName || !email || !phone || !address || !city) return badRequest("Missing delivery details");

  let itemInputs: OrderItemInput[];
  try { itemInputs = JSON.parse(String(formData.get("items") ?? "[]")); } catch { return badRequest("Invalid items"); }
  if (!Array.isArray(itemInputs) || itemInputs.length === 0) return badRequest("Cart is empty");
  const quantities = new Map<string, { id: number; qty: number; size: string | null }>();
  for (const input of itemInputs) {
    const id = Number(input.id), qty = Number(input.qty), size = input.size == null ? null : String(input.size).trim();
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || (input.size != null && !size)) return badRequest("Invalid item in cart");
    const key = `${id}:${size ?? ""}`, current = quantities.get(key);
    quantities.set(key, { id, qty: (current?.qty ?? 0) + qty, size });
  }

  const db = getDb();
  const productIds = [...new Set([...quantities.values()].map((item) => item.id))];
  const productDocs = await Promise.all(productIds.map((id) => db.collection("products").doc(String(id)).get()));
  const productsById = new Map(productDocs.map((doc) => [Number(doc.id), doc.data()]));
  const items: { id: number; product_id: number; name: string; image: string | null; price: number; qty: number; size: string | null }[] = [];
  let subtotal = 0;
  for (const entry of quantities.values()) {
    const product = productsById.get(entry.id), qty = entry.qty;
    if (!product || !product.is_active) return badRequest("An item in your cart is no longer available. Please remove it and try again.", 409);
    if (qty > MAX_QTY_PER_ITEM) return badRequest(`You can order at most ${MAX_QTY_PER_ITEM} of ${product.name}.`);
    const categoryDoc = await db.collection("categories").doc(String(product.category_id)).get();
    const categoryText = `${categoryDoc.data()?.name ?? ""} ${categoryDoc.data()?.slug ?? ""}`.toLowerCase();
    const requiresSize = /shoe|footwear|sneaker|boot|cloth|apparel|fashion|shirt|dress|wear/.test(categoryText);
    if (requiresSize && !entry.size) return badRequest(`Please select a size for ${product.name}.`, 409);
    if (entry.size) {
      const available = Number(product.size_stock?.[entry.size] ?? 0);
      if (available < qty) return badRequest(available === 0 ? `Size ${entry.size} of ${product.name} is unavailable.` : `Only ${available} of size ${entry.size} for ${product.name} remain.`, 409);
    } else if (typeof product.stock === "number" && qty > product.stock) return badRequest(product.stock === 0 ? `${product.name} is sold out.` : `Only ${product.stock} of ${product.name} left. Please lower the quantity.`, 409);
    subtotal += product.price * qty;
    items.push({ id: await nextId("order_items"), product_id: product.id, name: product.name, image: product.image ?? null, price: product.price, qty, size: entry.size });
  }

  const deliveryFee = DELIVERY_FEE, total = subtotal + deliveryFee;
  const dailyAmount = paymentMethod === "pay-small-small" ? Number(formData.get("dailyAmount")) : null;
  if (paymentMethod === "pay-small-small" && (!Number.isSafeInteger(dailyAmount) || ![1000, 1500].includes(dailyAmount!))) return badRequest("Choose ₦1,000 or ₦1,500 per day for Pay Small Small.");
  const expectedTotal = Number(formData.get("expectedTotal"));
  if (Number.isFinite(expectedTotal) && expectedTotal !== total) return badRequest(`Prices have changed since you started checkout. The new total is ₦${total.toLocaleString()}. Please review your cart and try again.`, 409);

  let klumpReference: string | null = null;
  if (paymentMethod === "klump") {
    klumpReference = String(formData.get("klumpReference") ?? "").trim() || null;
    if (!klumpReference) return badRequest("Missing Klump payment reference");
    const used = await db.collection("orders").where("klump_reference", "==", klumpReference).limit(1).get();
    if (!used.empty) return badRequest("This Klump payment has already been used for an order", 409);
    const verification = await verifyKlumpTransaction(klumpReference);
    if (!verification.ok) return badRequest(verification.error, verification.status === 500 ? 500 : 402);
    if (verification.amount !== null && verification.amount < total) return badRequest("The Klump payment amount does not match this order", 402);
  }

  const orderId = await nextId("orders"), orderRef = db.collection("orders").doc(String(orderId));
  await orderRef.set({
    id: orderId, user_id: sessionUser.id, status: "pending", payment_method: paymentMethod,
    full_name: fullName, email, phone, address, city, subtotal, delivery_fee: deliveryFee, total,
    daily_amount: dailyAmount, paid_amount: 0, next_due_date: null, last_reminder_date: null, paystack_subscription_status: null, paystack_plan_code: null,
    paystack_reference: null, paystack_status: paymentMethod === "klump" ? "not-applicable" : "pending",
    klump_reference: klumpReference, has_receipt: false, receipt_filename: null, items,
    created_at: new Date().toISOString(),
  });

  if (paymentMethod === "paystack" || paymentMethod === "pay-small-small") {
    const amount = paymentMethod === "paystack" ? total : Math.min(dailyAmount!, total);
    const reference = `FIDEX-${paymentMethod === "paystack" ? "PAY" : "PSM"}-${orderId}-${Date.now()}`;
    try {
      let planCode: string | undefined;
      let invoiceLimit = 0;
      if (paymentMethod === "pay-small-small" && amount < total) {
        invoiceLimit = Math.max(1, Math.floor(total / amount));
        const plan = await createPaystackDailyPlan({
          name: `Fidex Order FX-${orderId} Daily Contribution`,
          amountNaira: amount,
          invoiceLimit,
        });
        planCode = plan.plan_code;
      }
      const initialized = await initializePaystack({
        email, amountNaira: amount, reference,
        callbackUrl: `${request.nextUrl.origin}/checkout/verify`,
        ...(planCode ? { planCode } : {}),
        metadata: { order_id: orderId, payment_type: paymentMethod, ...(planCode ? { paystack_plan_code: planCode } : {}) },
      });
      await orderRef.update({
        paystack_reference: reference,
        ...(planCode ? { paystack_plan_code: planCode, paystack_invoice_limit: invoiceLimit, paystack_subscription_status: "pending" } : {}),
      });
      await db.collection("paystack_payments").doc(reference).set({
        reference, order_id: orderId, user_id: sessionUser.id, amount,
        kind: paymentMethod === "paystack" ? "full" : (planCode ? "initial-subscription" : "initial-contribution"),
        status: "pending", created_at: new Date().toISOString(),
      });
      return NextResponse.json({ order: { id: orderId, orderNumber: `FX-${orderId}` }, authorizationUrl: initialized.authorization_url }, { status: 201 });
    } catch (error) {
      await orderRef.delete();
      return badRequest(error instanceof Error ? error.message : "Unable to initialize Paystack payment", 502);
    }
  }
  return NextResponse.json({ order: { id: orderId, orderNumber: `FX-${orderId}` } }, { status: 201 });
}
