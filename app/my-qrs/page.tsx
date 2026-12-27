"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCodeStyling, { DotType } from "qr-code-styling";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

interface DownloadedQrItem {
  id: string;
  target_url: string;
  kind: "normal" | "meme";
  format: "png" | "svg";
  dot_style: string;
  fg_color: string;
  bg_color: string;
  meme_template: string | null;
  meme_headline: string | null;
  created_at: string;
}

function QrThumb({ item }: { item: DownloadedQrItem }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = "";
    const qr = new QRCodeStyling({
      width: 140,
      height: 140,
      type: "canvas",
      data: item.target_url,
      margin: 6,
      qrOptions: { errorCorrectionLevel: "H" },
      dotsOptions: {
        type: (item.dot_style as DotType) || "rounded",
        color: item.fg_color || "#111827",
      },
      backgroundOptions: {
        color: item.bg_color || "#ffffff",
      },
    });
    qr.append(ref.current);
  }, [item]);

  return (
    <div
      ref={ref}
      className="grid place-items-center rounded-xl border border-[#e2e5ea] bg-[#f1f3f5] p-3 [&>canvas]:rounded"
    />
  );
}

export default function MyQrsPage() {
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [items, setItems] = useState<DownloadedQrItem[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const { data } = await supabaseBrowser.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setSignedIn(false);
        setLoading(false);
        return;
      }
      setSignedIn(true);
      try {
        const res = await fetch("/api/my-qrs", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || "Could not load your downloaded QRs.");
        } else {
          setItems(json.items ?? []);
        }
      } catch {
        setError("Network error loading your QR history.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-8 text-[#111827]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-sm font-medium text-[#1d4ed8] hover:underline">
            ← Back to QR Studio
          </Link>
          <h1 className="mt-2 text-2xl font-bold">My Downloaded QRs</h1>
          <p className="text-xs text-[#5b6472]">
            All QR codes you created and downloaded on your account.
          </p>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-[#5b6472]">Loading your QR codes...</p>
      ) : !signedIn ? (
        <div className="rounded-2xl border border-[#e2e5ea] bg-white p-6 text-sm">
          <p className="font-medium">Please sign in on the home page to view your downloaded QRs.</p>
          <Link
            href="/"
            className="mt-3 inline-block rounded-lg bg-[#1d4ed8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e40af]"
          >
            Go to Sign In
          </Link>
        </div>
      ) : error ? (
        <p className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4 text-sm text-[#991b1b]">
          {error}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-[#e2e5ea] bg-white p-6 text-sm text-[#5b6472]">
          You haven&apos;t downloaded any QR codes yet. Create one in QR Studio and click Download PNG or SVG!
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-[#e2e5ea] bg-white p-4 shadow-sm"
            >
              <QrThumb item={item} />
              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      item.kind === "meme"
                        ? "bg-[#fef3c7] text-[#92400e]"
                        : "bg-[#eff6ff] text-[#1d4ed8]"
                    }`}
                  >
                    {item.kind === "meme" ? "Meme Style QR" : "Normal QR"}
                  </span>
                  <span className="font-mono uppercase text-[#5b6472]">{item.format}</span>
                </div>
                {item.meme_headline && (
                  <p className="font-semibold text-[#111827]">{item.meme_headline}</p>
                )}
                <p className="truncate font-mono text-[#5b6472]" title={item.target_url}>
                  {item.target_url}
                </p>
                <p className="text-[11px] text-[#5b6472]">
                  {new Date(item.created_at).toLocaleString()}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
