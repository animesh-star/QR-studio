import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json({ error: "Webhook secret not configured." }, { status: 500 });
  }

  const signature = request.headers.get("x-razorpay-signature") || "";
  const rawBody = await request.text();

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  let event: {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string } };
      refund?: { entity?: { payment_id?: string; order_id?: string } };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();

  try {
    // 1. Pending refund: mark refund_pending without revoking yet
    if (event.event === "refund.created") {
      const paymentId = event.payload?.refund?.entity?.payment_id ?? null;
      const orderId =
        event.payload?.refund?.entity?.order_id ??
        event.payload?.payment?.entity?.order_id ??
        null;
      const { error } = await supabase.rpc("process_refund_order", {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_action: "pending",
      });
      if (error) {
        return NextResponse.json({ error: "Failed to record pending refund." }, { status: 500 });
      }
      return NextResponse.json({ received: true });
    }

    // 2. Failed refund: restore order to 'paid'
    if (event.event === "refund.failed") {
      const paymentId = event.payload?.refund?.entity?.payment_id ?? null;
      const orderId =
        event.payload?.refund?.entity?.order_id ??
        event.payload?.payment?.entity?.order_id ??
        null;
      const { error } = await supabase.rpc("process_refund_order", {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_action: "failed",
      });
      if (error) {
        return NextResponse.json({ error: "Failed to revert pending refund." }, { status: 500 });
      }
      return NextResponse.json({ received: true });
    }

    // 3. Finalized refund / dispute: revoke unused credits & deactivate links atomically
    if (event.event === "refund.processed" || event.event === "payment.dispute.created") {
      const paymentId =
        event.payload?.refund?.entity?.payment_id ??
        event.payload?.payment?.entity?.id ??
        null;
      const orderId =
        event.payload?.refund?.entity?.order_id ??
        event.payload?.payment?.entity?.order_id ??
        null;

      if (!paymentId && !orderId) return NextResponse.json({ received: true });

      const { error } = await supabase.rpc("process_refund_order", {
        p_order_id: orderId,
        p_payment_id: paymentId,
        p_action: "finalize",
      });
      if (error) {
        return NextResponse.json({ error: "Failed to finalize refund." }, { status: 500 });
      }
      return NextResponse.json({ received: true });
    }

    // 4. Successful payment capture
    if (event.event !== "payment.captured" && event.event !== "order.paid") {
      return NextResponse.json({ received: true });
    }

    const payment = event.payload?.payment?.entity;
    const orderId = payment?.order_id;
    const paymentId = payment?.id;
    if (!orderId || !paymentId) {
      return NextResponse.json({ received: true });
    }

    const { data: orderRow, error: orderErr } = await supabase
      .from("payment_orders")
      .select("user_id, pack_id, credits, amount_paise")
      .eq("order_id", orderId)
      .maybeSingle();

    if (orderErr) {
      return NextResponse.json({ error: "Order lookup failed." }, { status: 500 });
    }
    if (!orderRow || !orderRow.user_id) {
      return NextResponse.json({ received: true });
    }

    const { error: rpcErr } = await supabase.rpc("process_paid_order", {
      p_order_id: orderId,
      p_user_id: orderRow.user_id,
      p_pack_id: orderRow.pack_id,
      p_credits: orderRow.credits,
      p_amount_paise: orderRow.amount_paise,
      p_payment_id: paymentId,
    });

    if (rpcErr) {
      return NextResponse.json({ error: "Failed to process payment." }, { status: 500 });
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
