import { NextResponse } from "next/server";
import { DOWNLOAD_PRICES, QrDownloadKind } from "@/lib/billing";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`ls-checkout:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many payment attempts. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const apiKey = process.env.LEMONSQUEEZY_API_KEY;
  const storeId = process.env.LEMONSQUEEZY_STORE_ID;
  const normalVariantId = process.env.LEMONSQUEEZY_VARIANT_NORMAL_ID;
  const memeVariantId = process.env.LEMONSQUEEZY_VARIANT_MEME_ID;

  if (!apiKey || !storeId || !normalVariantId || !memeVariantId) {
    return NextResponse.json(
      { error: "Lemon Squeezy keys are not configured on the server." },
      { status: 500 }
    );
  }

  let body: { packId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const packId = typeof body.packId === "string" ? body.packId : "";
  const pack = DOWNLOAD_PRICES[packId as QrDownloadKind];
  if (!pack) {
    return NextResponse.json({ error: "Invalid QR download type." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const user = userData.user;
    const variantId = pack.id === "meme" ? memeVariantId : normalVariantId;
    const origin = new URL(request.url).origin;

    const lsRes = await fetch("https://api.lemonsqueezy.com/v1/checkouts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/vnd.api+json",
        "Content-Type": "application/vnd.api+json",
      },
      body: JSON.stringify({
        data: {
          type: "checkouts",
          attributes: {
            product_options: {
              redirect_url: `${origin}/?ls=success`,
              enabled_variants: [Number(variantId)],
            },
            checkout_data: {
              email: user.email ?? undefined,
              custom: {
                user_id: user.id,
                pack_id: pack.id,
                credits: String(pack.credits),
              },
            },
          },
          relationships: {
            store: { data: { type: "stores", id: String(storeId) } },
            variant: { data: { type: "variants", id: String(variantId) } },
          },
        },
      }),
    });

    if (!lsRes.ok) {
      return NextResponse.json(
        { error: "Could not create Lemon Squeezy checkout." },
        { status: 502 }
      );
    }

    const json = (await lsRes.json()) as {
      data?: { attributes?: { url?: string } };
    };
    const checkoutUrl = json.data?.attributes?.url;
    if (!checkoutUrl) {
      return NextResponse.json(
        { error: "Invalid response from Lemon Squeezy." },
        { status: 502 }
      );
    }

    return NextResponse.json({ checkoutUrl }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "International payment service unavailable." },
      { status: 500 }
    );
  }
}
