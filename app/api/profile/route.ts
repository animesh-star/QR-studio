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
      .select("is_adult, age_verified_at")
      .eq("user_id", userData.user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Could not load profile." }, { status: 500 });
    }

    return NextResponse.json({
      isAdult: data ? data.is_adult : null,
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

  let body: { isAdult?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body.isAdult !== "boolean") {
    return NextResponse.json({ error: "Field 'isAdult' must be a boolean." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const { error } = await supabase.from("user_profiles").upsert(
      {
        user_id: userData.user.id,
        is_adult: body.isAdult,
        age_verified_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (error) {
      return NextResponse.json({ error: "Could not save age preference." }, { status: 500 });
    }

    return NextResponse.json({ isAdult: body.isAdult });
  } catch {
    return NextResponse.json({ error: "Profile service unavailable." }, { status: 500 });
  }
}
