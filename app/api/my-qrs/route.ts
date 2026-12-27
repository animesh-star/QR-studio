import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`my-qrs:${ip}`, 60, 60_000);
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
      .from("downloaded_qrs")
      .select(
        "id, target_url, kind, format, dot_style, fg_color, bg_color, meme_template, meme_headline, created_at"
      )
      .eq("user_id", userData.user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ error: "Could not load your QR history." }, { status: 500 });
    }

    return NextResponse.json({ items: data ?? [] });
  } catch {
    return NextResponse.json({ error: "Service unavailable." }, { status: 500 });
  }
}
