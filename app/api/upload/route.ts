import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  validateUploadMeta,
  verifySameOrigin,
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

let bucketSynced = false;

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`upload:${ip}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
    );
  }

  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Sign in required to upload files." }, { status: 401 });
  }

  try {
    const supabaseAuth = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabaseAuth.auth.getUser(token);
    if (userErr || !userData.user) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }
  } catch {
    return NextResponse.json({ error: "Authentication service unavailable." }, { status: 500 });
  }

  let body: { fileType?: unknown; fileSize?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const fileType = typeof body.fileType === "string" ? body.fileType : "";
  const fileSize = typeof body.fileSize === "number" ? body.fileSize : 0;

  const check = validateUploadMeta(fileType, fileSize);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const objectPath = `${crypto.randomUUID()}.${check.ext}`;

  try {
    const supabase = getSupabaseAdmin();

    if (!bucketSynced) {
      await supabase.storage.updateBucket("qr-images", {
        public: true,
        fileSizeLimit: 52428800, // 50 MB
        allowedMimeTypes: [
          "image/png",
          "image/jpeg",
          "image/webp",
          "video/mp4",
          "video/webm",
          "video/quicktime",
        ],
      });
      bucketSynced = true;
    }

    const { data: signedData, error } = await supabase.storage
      .from("qr-images")
      .createSignedUploadUrl(objectPath);

    if (error || !signedData) {
      return NextResponse.json(
        { error: "Could not create upload URL." },
        { status: 500 }
      );
    }

    const { data: pubData } = supabase.storage
      .from("qr-images")
      .getPublicUrl(objectPath);

    return NextResponse.json(
      {
        signedUrl: signedData.signedUrl,
        publicUrl: pubData.publicUrl,
        path: objectPath,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Upload service unavailable." },
      { status: 500 }
    );
  }
}
