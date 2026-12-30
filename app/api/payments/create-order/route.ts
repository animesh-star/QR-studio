import { NextResponse } from "next/server";
import { DOWNLOAD_PRICES, QrDownloadKind } from "@/lib/billing";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`pay-order:${ip}`, 15, 60_000);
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

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return NextResponse.json(
      { error: "Razorpay keys are not configured on the server." },
      { status: 500 }
    );
  }

  let body: { packId?: unknown; currency?: unknown };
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

  const currency = body.currency === "USD" ? "USD" : "INR";
  const amount = currency === "USD" ? pack.amountUsdCents : pack.amountPaise;

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const userId = userData.user.id;

    // Reuse an unpaid order from the last 10 minutes for the same pack & currency to prevent duplicate orders
    const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data: existingOrder } = await supabase
      .from("payment_orders")
      .select("order_id, amount_paise")
      .eq("user_id", userId)
      .eq("pack_id", pack.id)
      .eq("amount_paise", amount)
      .eq("status", "created")
      .gte("created_at", tenMinAgo)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingOrder) {
      return NextResponse.json(
        {
          orderId: existingOrder.order_id,
          amountPaise: existingOrder.amount_paise,
          currency,
          keyId,
          label: pack.label,
          credits: pack.credits,
        },
        { status: 200 }
      );
    }

    const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        currency,
        receipt: `qr_${Date.now()}`,
        notes: {
          user_id: userId,
          pack_id: pack.id,
          credits: String(pack.credits),
          currency,
        },
      }),
    });

    if (!rzpRes.ok) {
      return NextResponse.json({ error: "Could not create Razorpay order." }, { status: 502 });
    }

    const order = (await rzpRes.json()) as { id: string; amount: number; currency: string };

    const { error: dbErr } = await supabase.from("payment_orders").insert({
      order_id: order.id,
      user_id: userId,
      pack_id: pack.id,
      credits: pack.credits,
      amount_paise: amount,
      status: "created",
    });

    if (dbErr) {
      return NextResponse.json({ error: "Failed to record payment order." }, { status: 500 });
    }

    return NextResponse.json(
      {
        orderId: order.id,
        amountPaise: order.amount,
        currency: order.currency,
        keyId,
        label: pack.label,
        credits: pack.credits,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Payment service unavailable." }, { status: 500 });
  }
}
