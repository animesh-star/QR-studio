import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[#111827]">
      <Link href="/" className="text-sm font-medium text-[#1d4ed8] hover:underline">
        ← Back to QR Studio
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Terms &amp; Conditions</h1>
      <p className="mt-1 text-xs text-[#5b6472]">
        Draft terms aligned with current QR Studio functionality — have a qualified legal professional review before commercial launch.
      </p>

      <div className="mt-6 space-y-5 text-sm leading-6 text-[#374151]">
        <section>
          <h2 className="font-semibold text-[#111827]">1. Service &amp; Pricing Model</h2>
          <p className="mt-1">
            QR Studio provides 1 free trial download per registered account. After the free trial, each download is priced per QR code: <strong>₹10</strong> for a Normal QR Code download and <strong>₹20</strong> for a Meme Style QR Code download, processed in INR via Razorpay.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">2. Acceptable Use</h2>
          <p className="mt-1">
            You are responsible for the URLs and media you upload or encode. You may not use QR Studio to distribute malware, phishing links, unlawful content, or infringing material.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">3. Refunds &amp; Cancellations</h2>
          <p className="mt-1">
            Purchases are governed by our{" "}
            <Link href="/refund-policy" className="font-semibold text-[#1d4ed8] hover:underline">
              Refund &amp; Cancellation Policy
            </Link>
            .
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">4. Disclaimer</h2>
          <p className="mt-1">
            QR codes and redirect links are provided &ldquo;as is&rdquo; without warranties of uninterrupted availability. Always test printed QR codes with multiple devices before mass printing.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">5. Contact</h2>
          <p className="mt-1">
            Questions or abuse reports:{" "}
            <a href="mailto:animeshweb.19@gmail.com" className="font-semibold text-[#1d4ed8] hover:underline">
              animeshweb.19@gmail.com
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
