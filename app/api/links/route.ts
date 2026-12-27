import { NextResponse } from "next/server";
import {
  checkRateLimit,
  generateSlug,
  getClientIp,
  validateSlug,
  validateTargetUrl,
  verifySameOrigin,
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

async function getAuthenticatedUserId(request: Request): Promise<string | null> {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return null;
    return data.user.id;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`links:${ip}`, 25, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please slow down." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  let body: { url?: unknown; slug?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body.url !== "string") {
    return NextResponse.json({ error: "Field 'url' must be a string." }, { status: 400 });
  }

  const urlCheck = validateTargetUrl(body.url);
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.error }, { status: 400 });
  }

  let slug = generateSlug();
  if (typeof body.slug === "string" && body.slug.trim() !== "") {
    const requested = body.slug.trim();
    if (!validateSlug(requested)) {
      return NextResponse.json(
        { error: "Slug must be 3–32 characters (letters, numbers, - or _)." },
        { status: 400 }
      );
    }
    slug = requested;
  }

  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required to create links." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("links")
      .insert({ slug, target_url: urlCheck.url, user_id: userId })
      .select("slug, target_url, scans, created_at")
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "This custom slug is already taken." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: "Failed to save link." }, { status: 500 });
    }

    const origin = new URL(request.url).origin;
    return NextResponse.json(
      {
        slug: data.slug,
        shortUrl: `${origin}/r/${data.slug}`,
        targetUrl: data.target_url,
        scans: data.scans,
        createdAt: data.created_at,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Server configuration error." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`links-patch:${ip}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please slow down." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required to edit links." }, { status: 401 });
  }

  let body: { slug?: unknown; url?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (!validateSlug(slug)) {
    return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
  }

  if (typeof body.url !== "string") {
    return NextResponse.json({ error: "Field 'url' must be a string." }, { status: 400 });
  }
  const urlCheck = validateTargetUrl(body.url);
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.error }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("links")
      .update({ target_url: urlCheck.url })
      .eq("slug", slug)
      .eq("user_id", userId)
      .select("slug, target_url, scans, created_at")
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Link not found or not owned by you." }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Server configuration error." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`links-get:${ip}`, 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please slow down." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug")?.trim() ?? "";

  if (!validateSlug(slug)) {
    return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("links")
      .select("slug, target_url, scans, created_at")
      .eq("slug", slug)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: "Link not found." }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: "Server configuration error." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`links-del:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please slow down." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Sign in required to delete links." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug")?.trim() ?? "";
  if (!validateSlug(slug)) {
    return NextResponse.json({ error: "Invalid slug." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("links")
      .delete()
      .eq("slug", slug)
      .eq("user_id", userId)
      .select("slug")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Failed to delete link." }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Link not found or not owned by you." }, { status: 404 });
    }

    return NextResponse.json({ deleted: data.slug });
  } catch {
    return NextResponse.json({ error: "Server configuration error." }, { status: 500 });
  }
}
