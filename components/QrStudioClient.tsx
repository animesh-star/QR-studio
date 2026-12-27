"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import QRCodeStyling, {
  CornerDotType,
  CornerSquareType,
  DotType,
  ErrorCorrectionLevel,
  GradientType,
} from "qr-code-styling";
import jsQR from "jsqr";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

interface SavedLink {
  slug: string;
  target_url: string;
  scans: number;
  created_at: string;
}

const PREVIEW_SIZE = 250;

type PresetKey = "classic" | "ocean" | "sunset" | "forest" | "berry" | "slate";

interface PresetConfig {
  label: string;
  swatch: string;
  dotStyle: DotType;
  cornerSquareStyle: CornerSquareType;
  cornerDotStyle: CornerDotType;
  fgColor: string;
  bgColor: string;
  useGradient: boolean;
  fgColor2: string;
  gradientType: GradientType;
}

const PRESETS: Record<PresetKey, PresetConfig> = {
  classic: {
    label: "Classic",
    swatch: "#111827",
    dotStyle: "rounded",
    cornerSquareStyle: "extra-rounded",
    cornerDotStyle: "dot",
    fgColor: "#111827",
    bgColor: "#ffffff",
    useGradient: false,
    fgColor2: "#2563eb",
    gradientType: "linear",
  },
  ocean: {
    label: "Ocean",
    swatch: "linear-gradient(135deg, #0f172a, #2563eb)",
    dotStyle: "dots",
    cornerSquareStyle: "extra-rounded",
    cornerDotStyle: "dot",
    fgColor: "#0f172a",
    bgColor: "#ffffff",
    useGradient: true,
    fgColor2: "#2563eb",
    gradientType: "linear",
  },
  sunset: {
    label: "Sunset",
    swatch: "linear-gradient(135deg, #be123c, #ea580c)",
    dotStyle: "classy-rounded",
    cornerSquareStyle: "extra-rounded",
    cornerDotStyle: "dot",
    fgColor: "#be123c",
    bgColor: "#fffaf7",
    useGradient: true,
    fgColor2: "#ea580c",
    gradientType: "linear",
  },
  forest: {
    label: "Forest",
    swatch: "linear-gradient(135deg, #064e3b, #059669)",
    dotStyle: "rounded",
    cornerSquareStyle: "dot",
    cornerDotStyle: "dot",
    fgColor: "#064e3b",
    bgColor: "#ffffff",
    useGradient: true,
    fgColor2: "#059669",
    gradientType: "radial",
  },
  berry: {
    label: "Berry",
    swatch: "linear-gradient(135deg, #4c1d95, #db2777)",
    dotStyle: "extra-rounded",
    cornerSquareStyle: "extra-rounded",
    cornerDotStyle: "dot",
    fgColor: "#4c1d95",
    bgColor: "#ffffff",
    useGradient: true,
    fgColor2: "#db2777",
    gradientType: "linear",
  },
  slate: {
    label: "Soft Slate",
    swatch: "#334155",
    dotStyle: "classy",
    cornerSquareStyle: "square",
    cornerDotStyle: "square",
    fgColor: "#334155",
    bgColor: "#f8fafc",
    useGradient: false,
    fgColor2: "#334155",
    gradientType: "linear",
  },
};

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "https://example.com";
  if (/^(https?:|mailto:|tel:|sms:|wifi:|data:)/i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function hexToLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = hexToLuminance(hexA);
  const l2 = hexToLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export default function QrStudioClient() {
  const [mode, setMode] = useState<"link" | "image">("link");
  const [linkUrl, setLinkUrl] = useState("https://instagram.com");
  const [imageUrl, setImageUrl] = useState("");
  const [shortUrl, setShortUrl] = useState("");
  const [isShortening, setIsShortening] = useState(false);
  const [isUploadingTargetImg, setIsUploadingTargetImg] = useState(false);

  const [logoDataUrl, setLogoDataUrl] = useState("");
  const [logoName, setLogoName] = useState("");
  const [logoSize, setLogoSize] = useState(32);
  const [logoMargin, setLogoMargin] = useState(6);
  const [hideBgDots, setHideBgDots] = useState(true);

  const [activePreset, setActivePreset] = useState<PresetKey | null>("classic");
  const [dotStyle, setDotStyle] = useState<DotType>("rounded");
  const [cornerSquareStyle, setCornerSquareStyle] = useState<CornerSquareType>("extra-rounded");
  const [cornerDotStyle, setCornerDotStyle] = useState<CornerDotType>("dot");
  const [ecLevel, setEcLevel] = useState<ErrorCorrectionLevel>("H");
  const [quietZone, setQuietZone] = useState(12);

  const [fgColor, setFgColor] = useState("#111827");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [useGradient, setUseGradient] = useState(false);
  const [fgColor2, setFgColor2] = useState("#2563eb");
  const [gradientType, setGradientType] = useState<GradientType>("linear");

  const [frameStyle, setFrameStyle] = useState<"none" | "banner" | "card">("none");
  const [frameText, setFrameText] = useState("SCAN ME");

  // Meme Card state
  const [memeTemplate, setMemeTemplate] = useState<"none" | "sad-cat" | "shiba" | "custom">("none");
  const [customMemeUrl, setCustomMemeUrl] = useState("");
  const [memeHeadline, setMemeHeadline] = useState("Pay Here");
  const [memeHeadlineColor, setMemeHeadlineColor] = useState("#be123c");
  const [memeHeadlineY, setMemeHeadlineY] = useState(14);
  const [memeQrX, setMemeQrX] = useState(22);
  const [memeQrY, setMemeQrY] = useState(59);
  const [memeQrSize, setMemeQrSize] = useState(31);
  const [memeQrTilt, setMemeQrTilt] = useState(-11);

  const [exportSize, setExportSize] = useState(1000);

  // Auth & My Links state
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [myLinks, setMyLinks] = useState<SavedLink[]>([]);
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [editingUrl, setEditingUrl] = useState("");

  const [scanStatus, setScanStatus] = useState<"good" | "warn" | "fail">("good");
  const [scanLabel, setScanLabel] = useState("Verified Scannable");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [decodedTarget, setDecodedTarget] = useState("https://instagram.com");
  const [statusMsg, setStatusMsg] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const qrRef = useRef<QRCodeStyling | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const memeInputRef = useRef<HTMLInputElement>(null);

  const activeData =
    mode === "link"
      ? shortUrl || normalizeUrl(linkUrl)
      : normalizeUrl(imageUrl);

  const buildOptions = useCallback(
    (size: number, type: "canvas" | "svg" = "canvas") => {
      const scaledMargin =
        size === PREVIEW_SIZE ? quietZone : Math.round((quietZone / PREVIEW_SIZE) * size);
      const dotsColor = useGradient
        ? {
            gradient: {
              type: gradientType,
              rotation: 0.78,
              colorStops: [
                { offset: 0, color: fgColor },
                { offset: 1, color: fgColor2 },
              ],
            },
          }
        : { color: fgColor };

      return {
        width: size,
        height: size,
        type,
        data: activeData,
        image: logoDataUrl || undefined,
        margin: scaledMargin,
        qrOptions: {
          errorCorrectionLevel: logoDataUrl ? ("H" as ErrorCorrectionLevel) : ecLevel,
        },
        imageOptions: {
          hideBackgroundDots: hideBgDots,
          imageSize: logoSize / 100,
          margin: logoMargin,
          crossOrigin: "anonymous",
        },
        dotsOptions: {
          type: dotStyle,
          ...dotsColor,
        },
        cornersSquareOptions: {
          type: cornerSquareStyle,
          color: fgColor,
        },
        cornersDotOptions: {
          type: cornerDotStyle,
          color: fgColor,
        },
        backgroundOptions: {
          color: bgColor,
        },
      };
    },
    [
      activeData,
      bgColor,
      cornerDotStyle,
      cornerSquareStyle,
      dotStyle,
      ecLevel,
      fgColor,
      fgColor2,
      gradientType,
      hideBgDots,
      logoDataUrl,
      logoMargin,
      logoSize,
      quietZone,
      useGradient,
    ]
  );

  const hasMemeBg =
    memeTemplate === "sad-cat" ||
    memeTemplate === "shiba" ||
    (memeTemplate === "custom" && Boolean(customMemeUrl));

  useEffect(() => {
    if (!qrRef.current) {
      qrRef.current = new QRCodeStyling(buildOptions(PREVIEW_SIZE));
    }
    if (containerRef.current) {
      containerRef.current.innerHTML = "";
      qrRef.current.append(containerRef.current);
      qrRef.current.update(buildOptions(PREVIEW_SIZE));
    }
    // Re-attach canvas when toggling between QR-only and Meme Card containers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMemeBg]);

  useEffect(() => {
    if (logoDataUrl && ecLevel !== "H") {
      setEcLevel("H");
    }
  }, [logoDataUrl, ecLevel]);

  useEffect(() => {
    if (!qrRef.current) return;
    qrRef.current.update(buildOptions(PREVIEW_SIZE));

    const nextWarnings: string[] = [];
    let critical = false;

    const r1 = contrastRatio(fgColor, bgColor);
    const r2 = useGradient ? contrastRatio(fgColor2, bgColor) : r1;
    const minRatio = Math.min(r1, r2);

    if (minRatio < 2.0) {
      critical = true;
      nextWarnings.push(
        `Critical low contrast (${minRatio.toFixed(1)}:1). Choose a darker QR color or lighter background.`
      );
    } else if (minRatio < 3.0) {
      nextWarnings.push(
        `Low contrast (${minRatio.toFixed(1)}:1). Aim for at least 3.0:1 for reliable scanning.`
      );
    }

    if (hexToLuminance(fgColor) > hexToLuminance(bgColor)) {
      nextWarnings.push(
        "Inverted colors (light dots on dark background). Test with multiple phone cameras before printing."
      );
    }

    if (quietZone < 10) {
      nextWarnings.push("Quiet zone is tight. Use at least 10–12 px margin for print scanning.");
    }

    if (activeData.length > 150) {
      nextWarnings.push(
        "Long URL creates dense dots. Use 'Create Dynamic Short Link' for easier scanning."
      );
    }

    const timer = setTimeout(() => {
      const canvas = containerRef.current?.querySelector("canvas");
      let verified = false;
      let decoded = activeData;

      if (canvas) {
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const result = jsQR(img.data, img.width, img.height, {
            inversionAttempts: "attemptBoth",
          });
          if (result && result.data === activeData) {
            verified = true;
            decoded = result.data;
          }
        }
      }

      setDecodedTarget(decoded);

      if (!verified) {
        critical = true;
        nextWarnings.unshift(
          "jsQR could not decode this preview. Increase contrast, quiet zone, or reduce logo size."
        );
      }

      setWarnings(nextWarnings);
      if (critical) {
        setScanStatus("fail");
        setScanLabel("Scan Risk");
      } else if (nextWarnings.length > 0) {
        setScanStatus("warn");
        setScanLabel("Verified (With Warnings)");
      } else {
        setScanStatus("good");
        setScanLabel("Verified Scannable");
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [activeData, bgColor, buildOptions, fgColor, fgColor2, quietZone, useGradient]);

  function flashStatus(msg: string) {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 3000);
  }

  function applyPreset(key: PresetKey) {
    const p = PRESETS[key];
    setActivePreset(key);
    setDotStyle(p.dotStyle);
    setCornerSquareStyle(p.cornerSquareStyle);
    setCornerDotStyle(p.cornerDotStyle);
    setFgColor(p.fgColor);
    setBgColor(p.bgColor);
    setUseGradient(p.useGradient);
    setFgColor2(p.fgColor2);
    setGradientType(p.gradientType);
  }

  const loadMyLinks = useCallback(async (uid: string) => {
    const { data } = await supabaseBrowser
      .from("links")
      .select("slug, target_url, scans, created_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false })
      .limit(15);
    if (data) setMyLinks(data as SavedLink[]);
  }, []);

  useEffect(() => {
    supabaseBrowser.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAccessToken(data.session?.access_token ?? null);
      if (data.session?.user) loadMyLinks(data.session.user.id);
    });

    const { data: listener } = supabaseBrowser.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAccessToken(session?.access_token ?? null);
      if (session?.user) {
        loadMyLinks(session.user.id);
        setAuthModalOpen(false);
      } else {
        setMyLinks([]);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, [loadMyLinks]);

  async function handleOAuth(provider: "google" | "github") {
    setAuthError("");
    setAuthBusy(true);
    const { error } = await supabaseBrowser.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setAuthError(error.message);
      setAuthBusy(false);
    }
  }

  async function handleEmailAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      if (authMode === "signup") {
        const { error } = await supabaseBrowser.auth.signUp({
          email: authEmail,
          password: authPassword,
        });
        if (error) throw error;
        flashStatus("Account created! Check your email if confirmation is enabled.");
        setAuthModalOpen(false);
      } else {
        const { error } = await supabaseBrowser.auth.signInWithPassword({
          email: authEmail,
          password: authPassword,
        });
        if (error) throw error;
        flashStatus("Signed in!");
        setAuthModalOpen(false);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSaveEditedLink(slug: string) {
    if (!accessToken) return;
    const res = await fetch("/api/links", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ slug, url: normalizeUrl(editingUrl) }),
    });
    const data = await res.json();
    if (!res.ok) {
      flashStatus(data.error || "Could not update link.");
      return;
    }
    setEditingSlug(null);
    if (user) loadMyLinks(user.id);
    flashStatus(`Updated /r/${slug} destination!`);
  }

  async function handleCreateShortLink() {
    setIsShortening(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const res = await fetch("/api/links", {
        method: "POST",
        headers,
        body: JSON.stringify({ url: normalizeUrl(linkUrl) }),
      });
      const data = await res.json();
      if (!res.ok) {
        flashStatus(data.error || "Could not create short link.");
        return;
      }
      setShortUrl(data.shortUrl);
      if (user) loadMyLinks(user.id);
      flashStatus(`Dynamic short link created: ${data.shortUrl}`);
    } catch {
      flashStatus("Network error creating short link.");
    } finally {
      setIsShortening(false);
    }
  }

  function resolveMediaMime(file: File): string {
    if (file.type) return file.type;
    const ext = file.name.split(".").pop()?.toLowerCase();
    const map: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
      mp4: "video/mp4",
      webm: "video/webm",
      mov: "video/quicktime",
    };
    return (ext && map[ext]) || "";
  }

  async function handleTargetImageUpload(file: File) {
    const fileType = resolveMediaMime(file);
    setIsUploadingTargetImg(true);
    setStatusMsg("Preparing direct upload...");
    try {
      const metaRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileType, fileSize: file.size }),
      });
      const meta = await metaRes.json();
      if (!metaRes.ok) {
        flashStatus(meta.error || "Could not start upload.");
        return;
      }

      setStatusMsg("Uploading directly to storage...");
      const putRes = await fetch(meta.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": fileType,
          "x-upsert": "false",
        },
        body: file,
      });

      if (!putRes.ok) {
        const errText = await putRes.text();
        if (errText.includes("EntityTooLarge") || errText.includes("413")) {
          flashStatus(
            "File exceeds Supabase's 50 MB Free-tier limit. Use a smaller file or increase the limit in Supabase Storage Settings."
          );
        } else {
          flashStatus(
            `Upload rejected (${putRes.status}): ${errText.slice(0, 120) || "Check file size/plan limit."}`
          );
        }
        return;
      }

      setStatusMsg("Creating professional short QR link...");
      let finalUrl = meta.publicUrl as string;
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        const shortRes = await fetch("/api/links", {
          method: "POST",
          headers,
          body: JSON.stringify({ url: meta.publicUrl }),
        });
        if (shortRes.ok) {
          const shortData = await shortRes.json();
          if (shortData.shortUrl) finalUrl = shortData.shortUrl;
          if (user) loadMyLinks(user.id);
        }
      } catch {
        // Fallback to direct publicUrl if short-link creation fails
      }

      setImageUrl(finalUrl);
      flashStatus("Uploaded! Clean short QR link generated.");
    } catch {
      flashStatus("Network error uploading file.");
    } finally {
      setIsUploadingTargetImg(false);
    }
  }

  function handleLogoFile(file: File) {
    if (!file.type.startsWith("image/")) {
      flashStatus("Please choose a valid image file (PNG, JPG, WebP, SVG).");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawUrl = String(ev.target?.result || "");
      if (file.type === "image/svg+xml") {
        setLogoDataUrl(rawUrl);
        setLogoName(file.name);
        return;
      }
      // Downscale multi-megapixel center logos to max 512px for fast QR rendering
      const img = new Image();
      img.onload = () => {
        const maxDim = 512;
        if (img.naturalWidth <= maxDim && img.naturalHeight <= maxDim) {
          setLogoDataUrl(rawUrl);
        } else {
          const scale = maxDim / Math.max(img.naturalWidth, img.naturalHeight);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.naturalWidth * scale);
          canvas.height = Math.round(img.naturalHeight * scale);
          canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
          setLogoDataUrl(canvas.toDataURL("image/png"));
        }
        setLogoName(file.name);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }

  function selectMemePreset(preset: "none" | "sad-cat" | "shiba" | "custom") {
    setMemeTemplate(preset);
    if (preset === "sad-cat") {
      setMemeHeadline("Pay Here");
      setMemeHeadlineColor("#be123c");
      setMemeHeadlineY(14);
      setMemeQrX(22);
      setMemeQrY(59);
      setMemeQrSize(31);
      setMemeQrTilt(-11);
    } else if (preset === "shiba") {
      setMemeHeadline("Scan Me!");
      setMemeHeadlineColor("#9a3412");
      setMemeHeadlineY(14);
      setMemeQrX(50);
      setMemeQrY(72);
      setMemeQrSize(36);
      setMemeQrTilt(0);
    } else if (preset === "custom") {
      setMemeHeadline("Scan Here");
      setMemeHeadlineColor("#111827");
      setMemeHeadlineY(14);
      setMemeQrX(50);
      setMemeQrY(64);
      setMemeQrSize(34);
      setMemeQrTilt(0);
    }
  }

  function handleCustomMemeFile(file: File) {
    if (!file.type.startsWith("image/")) {
      flashStatus("Please choose a valid meme image (PNG, JPG, WebP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCustomMemeUrl(String(ev.target?.result || ""));
      selectMemePreset("custom");
    };
    reader.readAsDataURL(file);
  }

  const activeMemeSrc =
    memeTemplate === "sad-cat"
      ? "/memes/sad-cat-wallet.jpg"
      : memeTemplate === "shiba"
      ? "/memes/shiba-card.jpg"
      : memeTemplate === "custom"
      ? customMemeUrl
      : "";

  async function loadHtmlImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  async function renderCompositePngBlob(): Promise<Blob> {
    if (activeMemeSrc) {
      const bgImg = await loadHtmlImage(activeMemeSrc);
      const cardW = Math.max(1000, exportSize);
      const cardH = Math.round((bgImg.naturalHeight / bgImg.naturalWidth) * cardW);
      const qrPx = Math.round((memeQrSize / 100) * cardW);

      const exportQr = new QRCodeStyling(buildOptions(qrPx, "canvas"));
      const rawQrBlob = (await exportQr.getRawData("png")) as Blob;
      const qrBitmap = await createImageBitmap(rawQrBlob);

      const canvas = document.createElement("canvas");
      canvas.width = cardW;
      canvas.height = cardH;
      const ctx = canvas.getContext("2d")!;

      ctx.drawImage(bgImg, 0, 0, cardW, cardH);

      if (memeHeadline.trim()) {
        ctx.fillStyle = memeHeadlineColor;
        ctx.font = `800 ${Math.round(cardW * 0.085)}px Georgia, serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(memeHeadline.trim(), cardW / 2, (memeHeadlineY / 100) * cardH);
      }

      const cx = (memeQrX / 100) * cardW;
      const cy = (memeQrY / 100) * cardH;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((memeQrTilt * Math.PI) / 180);
      ctx.drawImage(qrBitmap, -qrPx / 2, -qrPx / 2, qrPx, qrPx);
      ctx.restore();

      return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
    }

    const exportQr = new QRCodeStyling(buildOptions(exportSize, "canvas"));
    const rawBlob = (await exportQr.getRawData("png")) as Blob;
    if (frameStyle === "none") return rawBlob;

    const qrBitmap = await createImageBitmap(rawBlob);
    const pad = Math.round(exportSize * 0.05);
    const labelHeight = Math.round(exportSize * 0.14);
    const totalW = exportSize + pad * 2;
    const totalH = exportSize + pad + labelHeight;
    const radius = Math.round(exportSize * 0.045);

    const canvas = document.createElement("canvas");
    canvas.width = totalW;
    canvas.height = totalH;
    const ctx = canvas.getContext("2d")!;

    const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    drawRoundRect(0, 0, totalW, totalH, radius);
    ctx.fillStyle = frameStyle === "banner" ? fgColor : "#ffffff";
    ctx.fill();

    if (frameStyle === "card") {
      const strokeW = Math.max(4, Math.round(exportSize * 0.012));
      drawRoundRect(strokeW / 2, strokeW / 2, totalW - strokeW, totalH - strokeW, radius);
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = fgColor;
      ctx.stroke();
    }

    ctx.drawImage(qrBitmap, pad, pad, exportSize, exportSize);
    const label = (frameText.trim() || "SCAN ME").toUpperCase();
    ctx.fillStyle = frameStyle === "banner" ? "#ffffff" : fgColor;
    ctx.font = `700 ${Math.round(exportSize * 0.055)}px Inter, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, totalW / 2, pad + exportSize + labelHeight / 2);

    return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
  }

  async function handleDownloadPng() {
    const blob = await renderCompositePngBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "custom-qr-code.png";
    a.click();
    URL.revokeObjectURL(url);
    flashStatus(`Downloaded ${exportSize}×${exportSize} PNG.`);
  }

  function handleDownloadSvg() {
    const exportQr = new QRCodeStyling(buildOptions(exportSize, "svg"));
    exportQr.download({ name: "custom-qr-code", extension: "svg" });
    flashStatus(
      frameStyle === "none"
        ? "Downloaded vector SVG."
        : "Downloaded vector SVG (use PNG to include outer frame)."
    );
  }

  async function handleCopyPng() {
    try {
      const blob = await renderCompositePngBlob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      flashStatus("QR code copied to clipboard.");
    } catch {
      flashStatus("Clipboard copy not supported here. Use Download PNG.");
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-[#111827]">
      <header className="border-b border-[#e2e5ea] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#111827] text-white font-bold text-sm">
              QR
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight">QR Studio</h1>
              <p className="text-xs text-[#5b6472]">
                Custom QR codes from any link, social profile, or image
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden text-xs font-medium text-[#5b6472] sm:inline">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={() => supabaseBrowser.auth.signOut()}
                  className="rounded-lg border border-[#e2e5ea] px-3 py-1.5 text-xs font-semibold text-[#5b6472] hover:bg-[#f1f3f5] hover:text-[#111827]"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthError("");
                  setAuthModalOpen(true);
                }}
                className="rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f2937]"
              >
                Sign In / Sign Up
              </button>
            )}
          <button
            type="button"
            onClick={() => {
              setMode("link");
              setLinkUrl("https://instagram.com");
              setImageUrl("");
              setShortUrl("");
              setLogoDataUrl("");
              setLogoName("");
              setLogoSize(32);
              setLogoMargin(6);
              setHideBgDots(true);
              applyPreset("classic");
              setEcLevel("H");
              setQuietZone(12);
              setFrameStyle("none");
              setFrameText("SCAN ME");
              setExportSize(1000);
              flashStatus("Reset to defaults.");
            }}
            className="rounded-lg border border-[#e2e5ea] px-3 py-1.5 text-xs font-semibold text-[#5b6472] hover:bg-[#f1f3f5] hover:text-[#111827]"
          >
            Reset
          </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-5 py-6 lg:grid-cols-[1.25fr_0.9fr]">
        {/* Controls */}
        <section className="flex flex-col gap-4">
          {/* 1. Content */}
          <div className="rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-full border border-[#e2e5ea] bg-[#f1f3f5] text-xs font-semibold">
                1
              </span>
              <h2 className="text-base font-semibold">Content</h2>
            </div>

            <div className="mb-3.5 inline-flex gap-1 rounded-xl bg-[#f1f3f5] p-1">
              <button
                type="button"
                onClick={() => setMode("link")}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                  mode === "link" ? "bg-white text-[#111827] shadow-sm" : "text-[#5b6472]"
                }`}
              >
                Link / Social
              </button>
              <button
                type="button"
                onClick={() => setMode("image")}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                  mode === "image" ? "bg-white text-[#111827] shadow-sm" : "text-[#5b6472]"
                }`}
              >
                Image Link / Upload
              </button>
            </div>

            {mode === "link" ? (
              <div>
                <label className="mb-1.5 block text-xs font-medium">Destination URL</label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={linkUrl}
                    onChange={(e) => {
                      setLinkUrl(e.target.value);
                      setShortUrl("");
                    }}
                    placeholder="https://example.com"
                    className="w-full rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isShortening}
                    onClick={handleCreateShortLink}
                    className="shrink-0 rounded-lg bg-[#111827] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1f2937] disabled:opacity-50"
                  >
                    {isShortening ? "Saving..." : "Dynamic Short Link"}
                  </button>
                </div>
                {shortUrl && (
                  <p className="mt-1.5 text-xs text-emerald-700">
                    Active short link: <code>{shortUrl}</code>
                  </p>
                )}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-[#5b6472]">Quick fill:</span>
                  {[
                    ["Instagram", "https://instagram.com/"],
                    ["YouTube", "https://youtube.com/@"],
                    ["X / Twitter", "https://x.com/"],
                    ["WhatsApp", "https://wa.me/"],
                    ["LinkedIn", "https://linkedin.com/in/"],
                  ].map(([label, prefix]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setLinkUrl(prefix);
                        setShortUrl("");
                      }}
                      className="rounded-full border border-[#e2e5ea] bg-[#f1f3f5] px-2.5 py-1 text-xs font-medium hover:bg-[#e5e7eb]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium">Hosted Image URL</label>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://example.com/photo.jpg"
                    className="w-full rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    Or Upload Image / Video to Host (PNG/JPG/WebP/MP4/WebM, max 50 MB)
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                    disabled={isUploadingTargetImg}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleTargetImageUpload(f);
                    }}
                    className="block w-full text-xs text-[#5b6472] file:mr-3 file:rounded-lg file:border-0 file:bg-[#111827] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2. Center Image / Logo */}
          <div className="rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-full border border-[#e2e5ea] bg-[#f1f3f5] text-xs font-semibold">
                2
              </span>
              <h2 className="text-base font-semibold">Center Image / Logo</h2>
            </div>

            <div
              onClick={() => logoInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleLogoFile(f);
              }}
              className="mb-3.5 cursor-pointer rounded-xl border border-dashed border-[#cbd2dc] p-4 hover:border-[#1d4ed8] hover:bg-[#f8faff]"
            >
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoFile(f);
                }}
              />
              {!logoDataUrl ? (
                <div className="text-sm text-[#5b6472]">
                  <strong className="block text-[#111827]">Click to upload an image</strong>
                  <span className="text-xs">PNG, JPG, WebP, or SVG</span>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoDataUrl}
                    alt="Center logo"
                    className="h-12 w-12 rounded-lg border border-[#e2e5ea] object-contain"
                  />
                  <div className="flex flex-col text-xs">
                    <span className="font-medium">{logoName}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLogoDataUrl("");
                        setLogoName("");
                      }}
                      className="text-left font-medium text-[#dc2626]"
                    >
                      Remove image
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${!logoDataUrl ? "opacity-50 pointer-events-none" : ""}`}>
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-medium">Logo Size</span>
                  <span className="rounded-full bg-[#f1f3f5] px-2 py-0.5 font-semibold text-[#5b6472]">
                    {logoSize}%
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={40}
                  value={logoSize}
                  onChange={(e) => setLogoSize(Number(e.target.value))}
                  className="w-full accent-[#1d4ed8]"
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-medium">Logo Padding</span>
                  <span className="rounded-full bg-[#f1f3f5] px-2 py-0.5 font-semibold text-[#5b6472]">
                    {logoMargin} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  value={logoMargin}
                  onChange={(e) => setLogoMargin(Number(e.target.value))}
                  className="w-full accent-[#1d4ed8]"
                />
              </div>
              <label className="col-span-full flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={hideBgDots}
                  onChange={(e) => setHideBgDots(e.target.checked)}
                  className="h-4 w-4 accent-[#1d4ed8]"
                />
                <span>Clear QR dots behind image</span>
              </label>
            </div>
          </div>

          {/* 3. Design & Colors */}
          <div className="rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-full border border-[#e2e5ea] bg-[#f1f3f5] text-xs font-semibold">
                3
              </span>
              <h2 className="text-base font-semibold">Design &amp; Colors</h2>
            </div>

            <div className="mb-4 grid grid-cols-3 gap-2">
              {(Object.keys(PRESETS) as PresetKey[]).map((key) => {
                const p = PRESETS[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyPreset(key)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                      activePreset === key
                        ? "border-[#1d4ed8] ring-2 ring-[#1d4ed8]/20"
                        : "border-[#e2e5ea] hover:bg-[#f1f3f5]"
                    }`}
                  >
                    <span className="h-3.5 w-3.5 rounded" style={{ background: p.swatch }} />
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Dot Pattern</label>
                <select
                  value={dotStyle}
                  onChange={(e) => {
                    setDotStyle(e.target.value as DotType);
                    setActivePreset(null);
                  }}
                  className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm"
                >
                  <option value="rounded">Rounded</option>
                  <option value="dots">Dots</option>
                  <option value="classy">Classy</option>
                  <option value="classy-rounded">Classy Rounded</option>
                  <option value="extra-rounded">Extra Rounded</option>
                  <option value="square">Square</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Corner Frame</label>
                <select
                  value={cornerSquareStyle}
                  onChange={(e) => {
                    setCornerSquareStyle(e.target.value as CornerSquareType);
                    setActivePreset(null);
                  }}
                  className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm"
                >
                  <option value="extra-rounded">Extra Rounded</option>
                  <option value="dot">Circle</option>
                  <option value="square">Square</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Corner Center</label>
                <select
                  value={cornerDotStyle}
                  onChange={(e) => {
                    setCornerDotStyle(e.target.value as CornerDotType);
                    setActivePreset(null);
                  }}
                  className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm"
                >
                  <option value="dot">Dot</option>
                  <option value="square">Square</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Error Correction</label>
                <select
                  value={ecLevel}
                  disabled={Boolean(logoDataUrl)}
                  onChange={(e) => setEcLevel(e.target.value as ErrorCorrectionLevel)}
                  className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm disabled:opacity-60"
                >
                  <option value="H">High (30% — Best with logo)</option>
                  <option value="Q">Quartile (25%)</option>
                  <option value="M">Medium (15%)</option>
                  <option value="L">Low (7%)</option>
                </select>
                {logoDataUrl && (
                  <p className="mt-1 text-[11px] text-[#5b6472]">
                    Locked to High (30%) while a center image is active.
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-medium">Quiet Zone (Margin)</span>
                  <span className="rounded-full bg-[#f1f3f5] px-2 py-0.5 font-semibold text-[#5b6472]">
                    {quietZone} px
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={32}
                  step={2}
                  value={quietZone}
                  onChange={(e) => setQuietZone(Number(e.target.value))}
                  className="w-full accent-[#1d4ed8]"
                />
              </div>
            </div>

            <div className="my-4 h-px bg-[#e2e5ea]" />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">QR Color</label>
                <div className="flex items-center gap-2 rounded-lg border border-[#e2e5ea] px-2.5 py-1.5">
                  <input
                    type="color"
                    value={fgColor}
                    onChange={(e) => {
                      setFgColor(e.target.value);
                      setActivePreset(null);
                    }}
                    className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-[#5b6472]">{fgColor}</span>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Background</label>
                <div className="flex items-center gap-2 rounded-lg border border-[#e2e5ea] px-2.5 py-1.5">
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => {
                      setBgColor(e.target.value);
                      setActivePreset(null);
                    }}
                    className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-[#5b6472]">{bgColor}</span>
                </div>
              </div>
            </div>

            <label className="mt-3 flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={useGradient}
                onChange={(e) => {
                  setUseGradient(e.target.checked);
                  setActivePreset(null);
                }}
                className="h-4 w-4 accent-[#1d4ed8]"
              />
              <span>Use two-color gradient</span>
            </label>

            {useGradient && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Gradient End Color</label>
                  <div className="flex items-center gap-2 rounded-lg border border-[#e2e5ea] px-2.5 py-1.5">
                    <input
                      type="color"
                      value={fgColor2}
                      onChange={(e) => {
                        setFgColor2(e.target.value);
                        setActivePreset(null);
                      }}
                      className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-xs text-[#5b6472]">{fgColor2}</span>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Gradient Type</label>
                  <select
                    value={gradientType}
                    onChange={(e) => {
                      setGradientType(e.target.value as GradientType);
                      setActivePreset(null);
                    }}
                    className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm"
                  >
                    <option value="linear">Linear</option>
                    <option value="radial">Radial</option>
                  </select>
                </div>
              </div>
            )}

            <div className="my-4 h-px bg-[#e2e5ea]" />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Outer Frame</label>
                <select
                  value={frameStyle}
                  onChange={(e) => setFrameStyle(e.target.value as "none" | "banner" | "card")}
                  className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm"
                >
                  <option value="none">No Frame</option>
                  <option value="banner">Bottom Banner</option>
                  <option value="card">Rounded Card Frame</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Frame Label</label>
                <input
                  type="text"
                  maxLength={28}
                  value={frameText}
                  disabled={frameStyle === "none"}
                  onChange={(e) => setFrameText(e.target.value)}
                  className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm disabled:opacity-50"
                />
              </div>
            </div>
          </div>

          {/* 4. Meme Card Style */}
          <div className="rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-full border border-[#e2e5ea] bg-[#f1f3f5] text-xs font-semibold">
                4
              </span>
              <h2 className="text-base font-semibold">Meme Card Style</h2>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { id: "none", label: "QR Only" },
                { id: "sad-cat", label: "Sad Cat Wallet" },
                { id: "shiba", label: "Polite Shiba" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectMemePreset(t.id as "none" | "sad-cat" | "shiba")}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                    memeTemplate === t.id
                      ? "border-[#1d4ed8] bg-[#f8faff] text-[#1d4ed8] ring-2 ring-[#1d4ed8]/20"
                      : "border-[#e2e5ea] hover:bg-[#f1f3f5]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => memeInputRef.current?.click()}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                  memeTemplate === "custom"
                    ? "border-[#1d4ed8] bg-[#f8faff] text-[#1d4ed8] ring-2 ring-[#1d4ed8]/20"
                    : "border-[#e2e5ea] hover:bg-[#f1f3f5]"
                }`}
              >
                Upload Meme
              </button>
              <input
                ref={memeInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleCustomMemeFile(f);
                }}
              />
            </div>

            {activeMemeSrc && (
              <div className="mt-4 space-y-3 border-t border-[#e2e5ea] pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Headline Text</label>
                    <input
                      type="text"
                      maxLength={32}
                      value={memeHeadline}
                      onChange={(e) => setMemeHeadline(e.target.value)}
                      placeholder="Pay Here"
                      className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Headline Color</label>
                    <div className="flex items-center gap-2 rounded-lg border border-[#e2e5ea] px-2.5 py-1.5">
                      <input
                        type="color"
                        value={memeHeadlineColor}
                        onChange={(e) => setMemeHeadlineColor(e.target.value)}
                        className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span className="font-mono text-xs text-[#5b6472]">{memeHeadlineColor}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium">QR Horizontal (X)</span>
                      <span className="font-semibold text-[#5b6472]">{memeQrX}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={memeQrX}
                      onChange={(e) => setMemeQrX(Number(e.target.value))}
                      className="w-full accent-[#1d4ed8]"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium">QR Vertical (Y)</span>
                      <span className="font-semibold text-[#5b6472]">{memeQrY}%</span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={90}
                      value={memeQrY}
                      onChange={(e) => setMemeQrY(Number(e.target.value))}
                      className="w-full accent-[#1d4ed8]"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium">QR Size</span>
                      <span className="font-semibold text-[#5b6472]">{memeQrSize}%</span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={55}
                      value={memeQrSize}
                      onChange={(e) => setMemeQrSize(Number(e.target.value))}
                      className="w-full accent-[#1d4ed8]"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="font-medium">QR Tilt</span>
                      <span className="font-semibold text-[#5b6472]">{memeQrTilt}°</span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={25}
                      value={memeQrTilt}
                      onChange={(e) => setMemeQrTilt(Number(e.target.value))}
                      className="w-full accent-[#1d4ed8]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Live Preview */}
        <aside className="lg:sticky lg:top-5 lg:self-start">
          <div className="rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-base font-semibold">Live Preview</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  scanStatus === "good"
                    ? "bg-[#ecfdf3] text-[#067647]"
                    : scanStatus === "warn"
                    ? "bg-[#fffaeb] text-[#b54708]"
                    : "bg-[#fef2f2] text-[#b91c1c]"
                }`}
              >
                {scanLabel}
              </span>
            </div>

            <div className="grid min-h-[290px] place-items-center rounded-xl border border-[#e2e5ea] bg-[#f1f3f5] p-5">
              {activeMemeSrc ? (
                <div className="relative w-full max-w-[300px] overflow-hidden rounded-xl shadow-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={activeMemeSrc} alt="Meme card template" className="block w-full h-auto" />
                  {memeHeadline.trim() && (
                    <div
                      className="pointer-events-none absolute inset-x-2 text-center font-serif text-2xl font-extrabold leading-tight"
                      style={{
                        top: `${memeHeadlineY}%`,
                        transform: "translateY(-50%)",
                        color: memeHeadlineColor,
                      }}
                    >
                      {memeHeadline}
                    </div>
                  )}
                  <div
                    ref={containerRef}
                    className="absolute [&>canvas]:block [&>canvas]:h-auto [&>canvas]:w-full [&>canvas]:rounded-sm"
                    style={{
                      left: `${memeQrX}%`,
                      top: `${memeQrY}%`,
                      width: `${memeQrSize}%`,
                      transform: `translate(-50%, -50%) rotate(${memeQrTilt}deg)`,
                    }}
                  />
                </div>
              ) : (
                <div
                  className="inline-flex flex-col items-center rounded-2xl"
                  style={
                    frameStyle === "banner"
                      ? { background: fgColor, padding: "12px 12px 0" }
                      : frameStyle === "card"
                      ? { background: "#ffffff", border: `3px solid ${fgColor}`, padding: "12px 12px 0" }
                      : undefined
                  }
                >
                  <div ref={containerRef} className="[&>canvas]:block [&>canvas]:rounded-lg" />
                  {frameStyle !== "none" && (
                    <div
                      className="w-full py-2.5 text-center text-sm font-bold tracking-widest"
                      style={{ color: frameStyle === "banner" ? "#ffffff" : fgColor }}
                    >
                      {(frameText.trim() || "SCAN ME").toUpperCase()}
                    </div>
                  )}
                </div>
              )}
            </div>

            {warnings.length > 0 && (
              <div
                className={`mt-3 flex flex-col gap-1 rounded-lg border px-3 py-2 text-xs ${
                  scanStatus === "fail"
                    ? "border-[#fecaca] bg-[#fef2f2] text-[#991b1b]"
                    : "border-[#fde68a] bg-[#fffbeb] text-[#92400e]"
                }`}
              >
                {warnings.map((w) => (
                  <span key={w}>• {w}</span>
                ))}
              </div>
            )}

            <div className="mt-2.5 flex min-w-0 items-center gap-1.5 overflow-hidden rounded-lg border border-[#e2e5ea] bg-[#f1f3f5] px-2.5 py-2 text-xs">
              <span className="shrink-0 font-medium text-[#5b6472]">Decoded Target:</span>
              <code className="min-w-0 flex-1 truncate font-mono">{decodedTarget}</code>
            </div>

            <div className="mt-4">
              <div className="mb-1 flex justify-between text-xs">
                <span className="font-medium">Export Resolution</span>
                <span className="rounded-full bg-[#f1f3f5] px-2 py-0.5 font-semibold text-[#5b6472]">
                  {exportSize} × {exportSize} px
                </span>
              </div>
              <input
                type="range"
                min={300}
                max={2000}
                step={100}
                value={exportSize}
                onChange={(e) => setExportSize(Number(e.target.value))}
                className="w-full accent-[#1d4ed8]"
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="rounded-lg bg-[#1d4ed8] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#1e40af]"
              >
                Download PNG
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="rounded-lg bg-[#111827] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#1f2937]"
              >
                Download SVG
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyPng}
              className="mt-2.5 w-full rounded-lg border border-[#e2e5ea] bg-white px-3 py-2.5 text-sm font-semibold hover:bg-[#f1f3f5]"
            >
              Copy PNG to Clipboard
            </button>

            <p className="mt-2.5 min-h-[18px] text-center text-xs text-[#5b6472]" role="status">
              {statusMsg}
            </p>
          </div>

          {user && (
            <div className="mt-4 rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">My Dynamic Links</h3>
                <button
                  type="button"
                  onClick={() => loadMyLinks(user.id)}
                  className="text-xs font-medium text-[#1d4ed8] hover:underline"
                >
                  Refresh
                </button>
              </div>
              {myLinks.length === 0 ? (
                <p className="text-xs text-[#5b6472]">
                  No saved links yet. Click &ldquo;Dynamic Short Link&rdquo; or upload media while signed in.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {myLinks.map((item) => (
                    <div
                      key={item.slug}
                      className="rounded-lg border border-[#e2e5ea] bg-[#f8fafc] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <code className="font-mono font-semibold text-[#111827]">
                          /r/{item.slug}
                        </code>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-[#e2e5ea] px-2 py-0.5 text-[11px] font-semibold">
                            {item.scans} scans
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSlug(item.slug);
                              setEditingUrl(item.target_url);
                            }}
                            className="font-medium text-[#1d4ed8] hover:underline"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                      {editingSlug === item.slug ? (
                        <div className="mt-2 flex gap-1.5">
                          <input
                            type="url"
                            value={editingUrl}
                            onChange={(e) => setEditingUrl(e.target.value)}
                            className="w-full rounded border border-[#cbd2dc] bg-white px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEditedLink(item.slug)}
                            className="rounded bg-[#1d4ed8] px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSlug(null)}
                            className="rounded border border-[#cbd2dc] bg-white px-2 py-1 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <p className="mt-1 truncate text-[#5b6472]">{item.target_url}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </main>

      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
          onClick={() => setAuthModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#e2e5ea] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">
                {authMode === "signin" ? "Sign in to QR Studio" : "Create QR Studio Account"}
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="text-sm text-[#5b6472] hover:text-[#111827]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => handleOAuth("google")}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#e2e5ea] bg-white px-3 py-2 text-sm font-semibold hover:bg-[#f1f3f5] disabled:opacity-50"
              >
                Continue with Google
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => handleOAuth("github")}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1f2937] disabled:opacity-50"
              >
                Continue with GitHub
              </button>
            </div>

            <div className="my-4 flex items-center gap-2 text-xs text-[#5b6472]">
              <div className="h-px flex-1 bg-[#e2e5ea]" />
              <span>or use email</span>
              <div className="h-px flex-1 bg-[#e2e5ea]" />
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              <input
                type="email"
                required
                placeholder="Email address"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6 chars)"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
              />
              {authError && <p className="text-xs text-[#dc2626]">{authError}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-lg bg-[#1d4ed8] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1e40af] disabled:opacity-50"
              >
                {authBusy
                  ? "Please wait..."
                  : authMode === "signin"
                  ? "Sign In"
                  : "Create Account"}
              </button>
            </form>

            <p className="mt-4 text-center text-xs text-[#5b6472]">
              {authMode === "signin" ? "Don't have an account? " : "Already have an account? "}
              <button
                type="button"
                onClick={() => {
                  setAuthError("");
                  setAuthMode(authMode === "signin" ? "signup" : "signin");
                }}
                className="font-semibold text-[#1d4ed8] hover:underline"
              >
                {authMode === "signin" ? "Create one" : "Sign in"}
              </button>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
