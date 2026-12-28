import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`profile-get:${ip}`, 60, 60_000);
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

    const { data, error } = await supabase
      .from("user_profiles")
      .select("email, full_name, avatar_url, auth_provider, signup_source, country, is_adult, age_verified_at, terms_accepted_at, last_seen_at")
      .eq("user_id", userData.user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Could not load profile." }, { status: 500 });
    }

    return NextResponse.json({
      isAdult: data ? data.is_adult : null,
      authProvider: data?.auth_provider ?? null,
      fullName: data?.full_name ?? null,
      country: data?.country ?? null,
      ageVerifiedAt: data?.age_verified_at ?? null,
    });
  } catch {
    return NextResponse.json({ error: "Profile service unavailable." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`profile-post:${ip}`, 20, 60_000);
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

  let body: { isAdult?: unknown; termsAccepted?: unknown; country?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.isAdult !== undefined && typeof body.isAdult !== "boolean") {
    return NextResponse.json({ error: "Field 'isAdult' must be a boolean." }, { status: 400 });
  }

  const bodyCountry =
    typeof body.country === "string" && body.country.trim().length >= 2
      ? body.country.trim().slice(0, 64)
      : null;

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const u = userData.user;
    const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
    const appMeta = (u.app_metadata ?? {}) as Record<string, unknown>;

    const fullName =
      typeof meta.full_name === "string"
        ? meta.full_name
        : typeof meta.name === "string"
        ? meta.name
        : typeof meta.user_name === "string"
        ? meta.user_name
        : null;
    const avatarUrl = typeof meta.avatar_url === "string" ? meta.avatar_url : null;
    const authProvider =
      typeof appMeta.provider === "string" ? appMeta.provider : "email";
    const signupSource = new URL(request.url).origin;
    const country =
      bodyCountry ||
      request.headers.get("x-nf-country") ||
      request.headers.get("x-country") ||
      request.headers.get("cf-ipcountry") ||
      request.headers.get("x-vercel-ip-country") ||
      null;
    const nowIso = new Date().toISOString();

    const payload: Record<string, unknown> = {
      user_id: u.id,
      email: u.email ?? null,
      full_name: fullName,
      avatar_url: avatarUrl,
      auth_provider: authProvider,
      signup_source: signupSource,
      ...(country ? { country } : {}),
      last_seen_at: nowIso,
    };

    if (typeof body.isAdult === "boolean") {
      payload.is_adult = body.isAdult;
      payload.age_verified_at = nowIso;
    }
    if (body.termsAccepted === true) {
      payload.terms_accepted_at = nowIso;
    }

    const { data: saved, error } = await supabase
      .from("user_profiles")
      .upsert(payload, { onConflict: "user_id" })
      .select("is_adult, auth_provider, full_name, country")
      .single();

    if (error) {
      return NextResponse.json({ error: "Could not save profile." }, { status: 500 });
    }

    return NextResponse.json({
      isAdult: saved.is_adult,
      authProvider: saved.auth_provider,
      fullName: saved.full_name,
      country: saved.country,
    });
  } catch {
    return NextResponse.json({ error: "Profile service unavailable." }, { status: 500 });
  }
}
