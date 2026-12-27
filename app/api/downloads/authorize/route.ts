import { NextResponse } from "next/server";
import { QrDownloadKind } from "@/lib/billing";
import {
  checkRateLimit,
  getClientIp,
  hashEmailForTrial,
  verifySameOrigin,
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`dl-auth:${ip}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many download requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Sign in required to download." }, { status: 401 });
  }

  let kind: QrDownloadKind = "normal";
  try {
    const body = (await request.json()) as { kind?: unknown };
    if (body.kind === "meme") kind = "meme";
  } catch {
    // Default to normal
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const userId = userData.user.id;
    const emailHash = userData.user.email ? hashEmailForTrial(userData.user.email) : null;

    // Atomic RPC debit (1 free trial, then sufficient normal or meme credit)
    const { data: rpcRows, error: rpcErr } = await supabase.rpc("consume_download_credit", {
      target_user_id: userId,
      target_kind: kind,
      target_email_hash: emailHash,
    });

    if (rpcErr || !Array.isArray(rpcRows) || !rpcRows[0]) {
      return NextResponse.json({ error: "Could not authorize download." }, { status: 500 });
    }

    const result = rpcRows[0] as {
      allowed: boolean;
      source: string;
      free_remaining: number;
      normal_credits: number;
      meme_credits: number;
    };

    if (!result.allowed) {
      return NextResponse.json(
        {
          allowed: false,
          reason: "payment_required",
          requiredKind: kind,
          freeRemaining: result.free_remaining,
          normalCredits: result.normal_credits,
          memeCredits: result.meme_credits,
        },
        { status: 402 }
      );
    }

    return NextResponse.json({
      allowed: true,
      source: result.source,
      freeRemaining: result.free_remaining,
      normalCredits: result.normal_credits,
      memeCredits: result.meme_credits,
    });
  } catch {
    return NextResponse.json({ error: "Download authorization failed." }, { status: 500 });
  }
}
