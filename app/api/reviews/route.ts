import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`reviews-post:${ip}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many feedback submissions. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  let body: {
    rating?: unknown;
    comment?: unknown;
    orderId?: unknown;
    packId?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rating = typeof body.rating === "number" ? Math.round(body.rating) : NaN;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "Please select a rating from 1 to 5 stars." }, { status: 400 });
  }

  const rawComment = typeof body.comment === "string" ? body.comment : "";
  const comment = rawComment.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  if (!comment || comment.length > 1000) {
    return NextResponse.json(
      { error: "Please enter feedback between 1 and 1000 characters." },
      { status: 400 }
    );
  }

  const orderId =
    typeof body.orderId === "string" && body.orderId.trim().length > 0
      ? body.orderId.trim().slice(0, 128)
      : null;
  const packId = body.packId === "normal" || body.packId === "meme" ? body.packId : null;

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const user = userData.user;
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const reviewerName =
      (typeof meta.full_name === "string" && meta.full_name.trim()) ||
      (typeof meta.name === "string" && meta.name.trim()) ||
      (user.email ? user.email.split("@")[0] : "Anonymous");

    const { data, error } = await supabase
      .from("reviews")
      .insert({
        user_id: user.id,
        order_id: orderId,
        pack_id: packId,
        rating,
        comment,
        reviewer_name: reviewerName.slice(0, 120),
      })
      .select("id")
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Could not save your feedback right now." }, { status: 500 });
    }

    return NextResponse.json({ saved: true, id: data.id }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Feedback service unavailable." }, { status: 500 });
  }
}
