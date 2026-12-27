import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { DOWNLOAD_PRICES } from "@/lib/billing";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request: Request) {
  const webhookSecret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  const normalVariantId = process.env.LEMONSQUEEZY_VARIANT_NORMAL_ID;
  const memeVariantId = process.env.LEMONSQUEEZY_VARIANT_MEME_ID;

  if (!webhookSecret || !normalVariantId || !memeVariantId) {
    return NextResponse.json({ error: "Webhook configuration missing." }, { status: 500 });
  }

  const signature = request.headers.get("x-signature") || "";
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

  let payload: {
    meta?: {
      event_name?: string;
      custom_data?: { user_id?: string };
    };
    data?: {
      id?: string;
      attributes?: {
        total?: number;
        first_order_item?: { variant_id?: number | string };
      };
    };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const eventName = payload.meta?.event_name;
  const rawOrderId = payload.data?.id;
  if (!rawOrderId) {
    return NextResponse.json({ received: true });
  }

  const orderId = `ls_${rawOrderId}`;
  const supabase = getSupabaseAdmin();

  try {
    // 1. Paid order: derive entitlement strictly from server-configured variant_id
    if (eventName === "order_created") {
      const userId = payload.meta?.custom_data?.user_id;
      const purchasedVariantId = String(
        payload.data?.attributes?.first_order_item?.variant_id ?? ""
      );

      if (!userId) return NextResponse.json({ received: true });

      let pack = null;
      if (purchasedVariantId === String(normalVariantId)) {
        pack = DOWNLOAD_PRICES.normal;
      } else if (purchasedVariantId === String(memeVariantId)) {
        pack = DOWNLOAD_PRICES.meme;
      }

      if (!pack) {
        return NextResponse.json({ error: "Unrecognized variant." }, { status: 400 });
      }

      const totalCents = payload.data?.attributes?.total ?? 0;

      const { error: rpcErr } = await supabase.rpc("process_paid_order", {
        p_order_id: orderId,
        p_user_id: userId,
        p_pack_id: pack.id,
        p_credits: pack.credits,
        p_amount_paise: totalCents,
        p_payment_id: orderId,
      });

      if (rpcErr) {
        return NextResponse.json({ error: "Could not process order." }, { status: 500 });
      }

      return NextResponse.json({ received: true });
    }

    // 2. Refunded order (also handles out-of-order delivery before order_created)
    if (eventName === "order_refunded") {
      const { error: rpcErr } = await supabase.rpc("process_refund_order", {
        p_order_id: orderId,
        p_payment_id: orderId,
        p_action: "finalize",
      });

      if (rpcErr) {
        return NextResponse.json({ error: "Could not process refund." }, { status: 500 });
      }
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
