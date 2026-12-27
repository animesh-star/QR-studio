import { NextResponse } from "next/server";
import { logSafeError } from "@/lib/logger";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from("links").select("slug").limit(1);
    if (error) {
      logSafeError("health-check", error.message);
      return NextResponse.json(
        { status: "degraded", timestamp: new Date().toISOString() },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { status: "ok", timestamp: new Date().toISOString() },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    logSafeError("health-check", err);
    return NextResponse.json(
      { status: "down", timestamp: new Date().toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
