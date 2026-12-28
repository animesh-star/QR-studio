import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[#111827]">
      <Link href="/" className="text-sm font-medium text-[#1d4ed8] hover:underline">
        ← Back to QR Studio
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Privacy Policy</h1>
      <p className="mt-1 text-xs text-[#5b6472]">
        Draft policy aligned with current QR Studio functionality — have a qualified legal professional review before commercial launch.
      </p>

      <div className="mt-6 space-y-5 text-sm leading-6 text-[#374151]">
        <section>
          <h2 className="font-semibold text-[#111827]">1. Information We Collect</h2>
          <ul className="mt-1 list-disc pl-5 space-y-1">
            <li><strong>Account Information:</strong> Email address, sign-up provider (`google`, `github`, or `email`), optional OAuth display name/avatar, Terms acceptance timestamp, and an 18+ age-group confirmation (`is_adult` yes/no, without storing date of birth).</li>
            <li><strong>Content You Provide:</strong> Destination URLs, uploaded images/videos for QR hosting, and custom short-link slugs.</li>
            <li><strong>Billing &amp; Usage Records:</strong> Free trial usage count, download credit balance, and Razorpay Order/Payment IDs. We do <strong>not</strong> store card numbers, CVVs, or UPI PINs (handled directly by Razorpay).</li>
          </ul>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">2. Why &amp; How Information Is Used</h2>
          <p className="mt-1">
            Information is processed solely to authenticate your account, generate QR codes, host uploaded media, resolve dynamic short-link redirects, enforce download trial/credit balances, and verify payments.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">3. Storage &amp; Third-Party Sharing</h2>
          <p className="mt-1">
            Account data, short links, billing balances, and uploaded files are stored using <strong>Supabase</strong>. Payments are processed by <strong>Razorpay</strong>. We do not sell your data and do not use Google Analytics, Meta Pixel, or advertising trackers.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">4. Retention &amp; Account Deletion</h2>
          <p className="mt-1">
            You can delete individual short links or request account deletion anytime from the <strong>My Dynamic Links</strong> panel. Deleting your account removes your personal login/email identity and deactivates your dynamic links. To prevent free-trial abuse and meet tax/accounting or chargeback obligations, we retain non-reversible hashed anti-abuse tokens (`SHA-256` email hashes) and anonymized payment order records (`order_id`, `payment_id`, amount, and status).
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-[#111827]">5. Privacy Contact</h2>
          <p className="mt-1">
            For privacy or data deletion requests, contact:{" "}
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
