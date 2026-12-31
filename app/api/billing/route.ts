import { NextResponse } from "next/server";
import { FREE_TRIAL_DOWNLOADS, isUnlimitedFreeEmail } from "@/lib/billing";
import { checkRateLimit, getClientIp, hashEmailForTrial } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`billing:${ip}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    if (isUnlimitedFreeEmail(userData.user.email)) {
      return NextResponse.json({
        unlimitedFree: true,
        freeRemaining: 1,
        normalCredits: 999,
        memeCredits: 999,
      });
    }

    const { data, error } = await supabase
      .from("user_billing")
      .select("free_downloads_used, download_credits, meme_credits")
      .eq("user_id", userData.user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Could not load billing status." }, { status: 500 });
    }

    let trialClaimedByEmail = false;
    if (userData.user.email) {
      const emailHash = hashEmailForTrial(userData.user.email);
      const { data: claim, error: claimErr } = await supabase
        .from("trial_claims")
        .select("email_hash")
        .eq("email_hash", emailHash)
        .maybeSingle();

      if (claimErr) {
        return NextResponse.json({ error: "Could not verify trial status." }, { status: 500 });
      }
      trialClaimedByEmail = Boolean(claim);
    }

    const freeUsed = trialClaimedByEmail
      ? FREE_TRIAL_DOWNLOADS
      : data?.free_downloads_used ?? 0;

    return NextResponse.json({
      freeRemaining: Math.max(0, FREE_TRIAL_DOWNLOADS - freeUsed),
      normalCredits: data?.download_credits ?? 0,
      memeCredits: data?.meme_credits ?? 0,
    });
  } catch {
    return NextResponse.json({ error: "Billing service unavailable." }, { status: 500 });
  }
}
