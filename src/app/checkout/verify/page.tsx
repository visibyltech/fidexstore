import PaymentVerification from "./PaymentVerification";
export default async function CheckoutVerificationPage({ searchParams }: { searchParams: Promise<{ reference?: string }> }) {
  const { reference } = await searchParams;
  return <PaymentVerification reference={reference ?? ""} />;
}
