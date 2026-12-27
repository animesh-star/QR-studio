import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`pay-verify:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many verification attempts." },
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
    return NextResponse.json({ error: "Razorpay keys not configured." }, { status: 500 });
  }

  let body: {
    razorpay_order_id?: unknown;
    razorpay_payment_id?: unknown;
    razorpay_signature?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const orderId = typeof body.razorpay_order_id === "string" ? body.razorpay_order_id : "";
  const paymentId = typeof body.razorpay_payment_id === "string" ? body.razorpay_payment_id : "";
  const signature = typeof body.razorpay_signature === "string" ? body.razorpay_signature : "";

  if (!orderId || !paymentId || !signature) {
    return NextResponse.json({ error: "Missing Razorpay payment fields." }, { status: 400 });
  }

  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const userId = userData.user.id;

    // Confirm payment is actually captured with Razorpay before granting credits
    const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const rzpPayRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${basicAuth}` },
    });
    if (!rzpPayRes.ok) {
      return NextResponse.json({ error: "Could not confirm payment capture." }, { status: 502 });
    }

    const rzpPayment = (await rzpPayRes.json()) as {
      status?: string;
      order_id?: string;
    };
    if (rzpPayment.order_id !== orderId) {
      return NextResponse.json({ error: "Payment order mismatch." }, { status: 400 });
    }
    if (rzpPayment.status !== "captured") {
      return NextResponse.json(
        { verified: false, pendingCapture: true, status: rzpPayment.status ?? "pending" },
        { status: 202 }
      );
    }

    const { data: orderRow, error: orderErr } = await supabase
      .from("payment_orders")
      .select("pack_id, credits, amount_paise, user_id")
      .eq("order_id", orderId)
      .eq("user_id", userId)
      .maybeSingle();

    if (orderErr || !orderRow) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const { data: rpcRows, error: rpcErr } = await supabase.rpc("process_paid_order", {
      p_order_id: orderId,
      p_user_id: userId,
      p_pack_id: orderRow.pack_id,
      p_credits: orderRow.credits,
      p_amount_paise: orderRow.amount_paise,
      p_payment_id: paymentId,
    });

    if (rpcErr || !Array.isArray(rpcRows) || !rpcRows[0]) {
      return NextResponse.json({ error: "Failed to credit order." }, { status: 500 });
    }

    return NextResponse.json({
      verified: true,
      normalCredits: rpcRows[0].normal_credits,
      memeCredits: rpcRows[0].meme_credits,
    });
  } catch {
    return NextResponse.json({ error: "Verification failed." }, { status: 500 });
  }
}
