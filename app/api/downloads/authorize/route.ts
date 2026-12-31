import { NextResponse } from "next/server";
import { QrDownloadKind, isUnlimitedFreeEmail } from "@/lib/billing";
import {
  checkRateLimit,
  getClientIp,
  hashEmailForTrial,
  verifySameOrigin,
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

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
  let format: "png" | "svg" = "png";
  let targetUrl = "";
  let dotStyle = "rounded";
  let fgColor = "#111827";
  let bgColor = "#ffffff";
  let memeTemplate: string | null = null;
  let memeHeadline: string | null = null;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (body.kind === "meme") kind = "meme";
    if (body.format === "svg") format = "svg";
    if (typeof body.targetUrl === "string") targetUrl = body.targetUrl.trim().slice(0, 2048);
    if (typeof body.dotStyle === "string") dotStyle = body.dotStyle.slice(0, 32);
    if (typeof body.fgColor === "string" && HEX_COLOR.test(body.fgColor)) fgColor = body.fgColor;
    if (typeof body.bgColor === "string" && HEX_COLOR.test(body.bgColor)) bgColor = body.bgColor;
    if (typeof body.memeTemplate === "string" && body.memeTemplate !== "none") {
      memeTemplate = body.memeTemplate.slice(0, 32);
    }
    if (typeof body.memeHeadline === "string" && body.memeHeadline.trim()) {
      memeHeadline = body.memeHeadline.trim().slice(0, 64);
    }
  } catch {
    // Default metadata
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const userId = userData.user.id;
    const isVipFree = isUnlimitedFreeEmail(userData.user.email);

    if (isVipFree) {
      if (targetUrl) {
        await supabase.from("downloaded_qrs").insert({
          user_id: userId,
          target_url: targetUrl,
          kind,
          format,
          dot_style: dotStyle,
          fg_color: fgColor,
          bg_color: bgColor,
          meme_template: memeTemplate,
          meme_headline: memeHeadline,
        });
      }

      return NextResponse.json({
        allowed: true,
        source: "unlimited_free",
        unlimitedFree: true,
        freeRemaining: 1,
        normalCredits: 999,
        memeCredits: 999,
      });
    }

    const emailHash = userData.user.email ? hashEmailForTrial(userData.user.email) : null;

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

    if (targetUrl) {
      await supabase.from("downloaded_qrs").insert({
        user_id: userId,
        target_url: targetUrl,
        kind,
        format,
        dot_style: dotStyle,
        fg_color: fgColor,
        bg_color: bgColor,
        meme_template: memeTemplate,
        meme_headline: memeHeadline,
      });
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
