import { NextResponse } from "next/server";
import { validateSlug, validateTargetUrl } from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  if (!validateSlug(slug)) {
    return NextResponse.redirect(new URL("/", request.url), 302);
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("links")
      .select("id, target_url, scans, is_active")
      .eq("slug", slug)
      .single();

    if (error || !data || data.is_active === false) {
      return NextResponse.redirect(new URL("/", request.url), 302);
    }

    const safeTarget = validateTargetUrl(data.target_url);
    if (!safeTarget.ok) {
      return NextResponse.redirect(new URL("/", request.url), 302);
    }

    // Atomic increment via RPC if available, fallback to update
    const rpcRes = await supabase.rpc("increment_link_scans", { link_slug: slug });
    if (rpcRes.error) {
      await supabase
        .from("links")
        .update({ scans: (data.scans ?? 0) + 1 })
        .eq("id", data.id);
    }

    return NextResponse.redirect(safeTarget.url, {
      status: 302,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return NextResponse.redirect(new URL("/", request.url), 302);
  }
}
