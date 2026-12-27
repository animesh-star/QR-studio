import Link from "next/link";

export default function RefundPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[#111827]">
      <Link href="/" className="text-sm font-medium text-[#1d4ed8] hover:underline">
        ← Back to QR Studio
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Refund &amp; Cancellation Policy</h1>
      <p className="mt-1 text-xs text-[#5b6472]">
        Draft policy aligned with digital pay-per-download credits — have a qualified legal professional review before commercial launch.
      </p>

      <div className="mt-6 space-y-5 text-sm leading-6 text-[#374151]">
        <section>
          <h2 className="font-semibold text-[#111827]">1. Free Trial Before Purchase</h2>
          <p className="mt-1">
            Every new account receives <strong>1 free QR download</strong> so you can test the generator, design quality, and scanning before purchasing download credits.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">2. Non-Refundable After Download (Digital Delivery)</h2>
          <p className="mt-1">
            QR code files (PNG/SVG) and download credits are digital goods delivered immediately. Once a payment is used to download a QR code, <strong>that purchase is non-refundable</strong> unless required by applicable law. If a refund or chargeback is processed after a download credit was already used, any unused credits are revoked and associated dynamic QR links (`/r/...`) are automatically deactivated.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">3. Failed or Duplicate Charges</h2>
          <p className="mt-1">
            If money was debited from your bank/UPI account due to a network error and credits were not added, or if you were charged twice for the same order, contact us with your Razorpay Payment ID for investigation and refund to your original payment method.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">4. Shipping Policy</h2>
          <p className="mt-1">
            QR Studio delivers digital files (PNG/SVG) and online credits only; no physical shipping applies.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">5. Refund Contact</h2>
          <p className="mt-1">
            Email:{" "}
            <a href="mailto:animeshweb.19@gmail.com" className="font-semibold text-[#1d4ed8] hover:underline">
              animeshweb.19@gmail.com
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}
