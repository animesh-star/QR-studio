import Link from "next/link";

export default function CookiesPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[#111827]">
      <Link href="/" className="text-sm font-medium text-[#1d4ed8] hover:underline">
        ← Back to QR Studio
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Cookie &amp; Storage Policy</h1>

      <div className="mt-6 space-y-5 text-sm leading-6 text-[#374151]">
        <section>
          <h2 className="font-semibold text-[#111827]">1. No Advertising or Analytics Trackers</h2>
          <p className="mt-1">
            QR Studio does <strong>not</strong> load Google Analytics, Meta Pixel, advertising networks, or third-party marketing trackers.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">2. Essential Browser Storage &amp; Payment Cookies</h2>
          <ul className="mt-1 list-disc pl-5 space-y-1">
            <li><strong>Authentication Session (Supabase Auth):</strong> Keeps you signed in and secures your dynamic links and download credits.</li>
            <li><strong>Terms &amp; Cookie Preferences:</strong> Stores `qr_studio_terms_accepted` and `qr_studio_cookie_consent`.</li>
            <li><strong>Razorpay Checkout:</strong> When you open the payment modal to buy download credits, Razorpay may set strictly necessary fraud-prevention and session cookies.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
