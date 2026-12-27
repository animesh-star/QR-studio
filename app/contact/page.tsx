import Link from "next/link";

export default function ContactPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-[#111827]">
      <Link href="/" className="text-sm font-medium text-[#1d4ed8] hover:underline">
        ← Back to QR Studio
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Contact &amp; Support</h1>
      <div className="mt-6 space-y-3 text-sm leading-6 text-[#374151]">
        <p>
          For privacy requests, account inquiries, or reporting abusive QR links:
        </p>
        <p className="rounded-lg border border-[#e2e5ea] bg-[#f8fafc] p-4 font-medium text-[#111827]">
          Email:{" "}
          <a href="mailto:animeshweb.19@gmail.com" className="text-[#1d4ed8] hover:underline">
            animeshweb.19@gmail.com
          </a>
        </p>
      </div>
    </main>
  );
}
