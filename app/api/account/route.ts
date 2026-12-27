import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  hashEmailForTrial,
  verifySameOrigin,
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`account-del:${ip}`, 5, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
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

    const userId = userData.user.id;

    // Preserve irreversible email hash if user already claimed free trial
    if (userData.user.email) {
      const { data: billing, error: billErr } = await supabase
        .from("user_billing")
        .select("free_downloads_used")
        .eq("user_id", userId)
        .maybeSingle();

      if (billErr) {
        return NextResponse.json({ error: "Could not verify billing state." }, { status: 500 });
      }

      if ((billing?.free_downloads_used ?? 0) > 0) {
        const { error: claimErr } = await supabase
          .from("trial_claims")
          .upsert(
            { email_hash: hashEmailForTrial(userData.user.email) },
            { onConflict: "email_hash", ignoreDuplicates: true }
          );
        if (claimErr) {
          return NextResponse.json({ error: "Could not finalize trial state." }, { status: 500 });
        }
      }
    }

    // Record previously active link IDs so we can restore them if deleteUser fails
    const { data: activeLinks, error: fetchLinksErr } = await supabase
      .from("links")
      .select("id")
      .eq("user_id", userId)
      .eq("is_active", true);

    if (fetchLinksErr) {
      return NextResponse.json({ error: "Could not read user links." }, { status: 500 });
    }

    const activeIds = (activeLinks ?? []).map((l) => l.id as string);

    // Deactivate links while keeping user_id intact until deleteUser succeeds
    const { error: deactivateErr } = await supabase
      .from("links")
      .update({ is_active: false })
      .eq("user_id", userId);

    if (deactivateErr) {
      return NextResponse.json({ error: "Failed to deactivate user links." }, { status: 500 });
    }

    const { error: delErr } = await supabase.auth.admin.deleteUser(userId);
    if (delErr) {
      if (activeIds.length > 0) {
        await supabase
          .from("links")
          .update({ is_active: true })
          .in("id", activeIds)
          .eq("user_id", userId);
      }
      return NextResponse.json({ error: "Failed to delete account." }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ error: "Account service unavailable." }, { status: 500 });
  }
}
