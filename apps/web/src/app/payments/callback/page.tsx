import { PaymentCallback } from "@/components/payment-callback";

export default async function PaymentCallbackPage({ searchParams }: { searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const { reference, trxref } = await searchParams;
  return <PaymentCallback reference={reference ?? trxref ?? ""} />;
}
