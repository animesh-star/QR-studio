"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import QRCodeStyling, {
  CornerDotType,
  CornerSquareType,
  DotType,
  ErrorCorrectionLevel,
  GradientType,
} from "qr-code-styling";
import jsQR from "jsqr";
import { DOWNLOAD_PRICES, type DownloadPriceOption, type QrDownloadKind } from "@/lib/billing";
import { FLAGS } from "@/lib/flags";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

type ToastVariant = "success" | "error" | "warning" | "info";
interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  onUndo?: () => void;
}

interface SavedLink {
  slug: string;
  target_url: string;
  scans: number;
  created_at: string;
}

const FREE_TRIAL_COUNTRIES = [
  "India",
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
  "United Arab Emirates",
  "Singapore",
  "Germany",
  "France",
  "Japan",
  "Brazil",
  "Indonesia",
  "Malaysia",
  "Netherlands",
  "Saudi Arabia",
  "South Africa",
  "South Korea",
  "Spain",
  "Italy",
  "Other",
] as const;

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
  const [authChecked, setAuthChecked] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [ageChoice, setAgeChoice] = useState<"yes" | "no" | "">("");
  const [countryChoice, setCountryChoice] = useState("");
  const [savedIsAdult, setSavedIsAdult] = useState<boolean | null>(null);
  const [savedCountry, setSavedCountry] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup" | "recovery" | "mfa_verify">("signin");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [myLinks, setMyLinks] = useState<SavedLink[]>([]);
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [editingUrl, setEditingUrl] = useState("");
  const [showStorageNotice, setShowStorageNotice] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Optional TOTP 2FA state
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaModalOpen, setMfaModalOpen] = useState(false);
  const [mfaQrSvg, setMfaQrSvg] = useState("");
  const [mfaSecret, setMfaSecret] = useState("");
  const [mfaChallengeId, setMfaChallengeId] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaError, setMfaError] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);

  // Billing & Paywall state
  const [freeRemaining, setFreeRemaining] = useState(1);
  const [normalCredits, setNormalCredits] = useState(0);
  const [memeCredits, setMemeCredits] = useState(0);
  const [unlimitedFree, setUnlimitedFree] = useState(false);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [payError, setPayError] = useState("");
  const [pendingFormat, setPendingFormat] = useState<"png" | "svg" | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewOrderId, setReviewOrderId] = useState<string | null>(null);
  const [reviewPackId, setReviewPackId] = useState<QrDownloadKind | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");

  const [scanStatus, setScanStatus] = useState<"good" | "warn" | "fail">("good");
  const [scanLabel, setScanLabel] = useState("Verified Scannable");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [decodedTarget, setDecodedTarget] = useState("https://instagram.com");
  const [statusMsg, setStatusMsg] = useState("");
  const [screenBlocked, setScreenBlocked] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const memeStageRef = useRef<HTMLDivElement>(null);
  const memeDragRef = useRef<{
    mode: "move" | "resize";
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origSize: number;
  } | null>(null);
  const qrRef = useRef<QRCodeStyling | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const memeInputRef = useRef<HTMLInputElement>(null);
  const blockTimerRef = useRef<number | null>(null);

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

  function dismissToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  function pushToast(
    message: string,
    variant: ToastVariant = "info",
    onUndo?: () => void
  ) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => {
      if (prev.some((t) => t.message === message)) return prev;
      return [...prev.slice(-3), { id, message, variant, onUndo }];
    });
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, onUndo ? 6000 : 4000);
  }

  function flashStatus(msg: string, variant: ToastVariant = "info") {
    setStatusMsg(msg);
    if (msg) pushToast(msg, variant);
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

  const loadBilling = useCallback(async (token: string) => {
    try {
      const res = await fetch("/api/billing", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setFreeRemaining(data.freeRemaining ?? 0);
        setNormalCredits(data.normalCredits ?? 0);
        setMemeCredits(data.memeCredits ?? 0);
        setUnlimitedFree(Boolean(data.unlimitedFree));
      }
    } catch {
      // Ignore transient billing fetch errors
    }
  }, []);

  const syncAgeProfile = useCallback(async (token: string) => {
    try {
      let pendingAge: boolean | undefined;
      let pendingCountry: string | undefined;
      let acceptedTerms = false;
      try {
        const stored = localStorage.getItem("qr_studio_is_adult");
        if (stored === "yes") pendingAge = true;
        else if (stored === "no") pendingAge = false;
        const storedCountry = localStorage.getItem("qr_studio_country");
        if (storedCountry) pendingCountry = storedCountry;
        acceptedTerms = localStorage.getItem("qr_studio_terms_accepted") === "1";
      } catch {
        // Ignore storage errors
      }

      const postRes = await fetch("/api/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...(pendingAge !== undefined ? { isAdult: pendingAge } : {}),
          ...(pendingCountry ? { country: pendingCountry } : {}),
          ...(acceptedTerms ? { termsAccepted: true } : {}),
        }),
      });
      if (postRes.ok) {
        const data = await postRes.json();
        setSavedIsAdult(typeof data.isAdult === "boolean" ? data.isAdult : null);
        setSavedCountry(typeof data.country === "string" ? data.country : null);
        return;
      }

      const res = await fetch("/api/profile", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSavedIsAdult(typeof data.isAdult === "boolean" ? data.isAdult : null);
        setSavedCountry(typeof data.country === "string" ? data.country : null);
      }
    } catch {
      // Ignore transient profile errors
    }
  }, []);

  const syncSessionWithAal = useCallback(
    async (uid: string, token: string) => {
      try {
        const { data: aalData } = await supabaseBrowser.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalData?.currentLevel === "aal1" && aalData?.nextLevel === "aal2") {
          setMfaRequired(true);
          setAuthMode("mfa_verify");
          setMfaCode("");
          setAuthError("");
          setAuthModalOpen(true);
          return;
        }
      } catch {
        // Proceed if MFA API unavailable
      }
      setMfaRequired(false);
      loadMyLinks(uid);
      loadBilling(token);
      syncAgeProfile(token);
      setAuthModalOpen(false);
    },
    [loadMyLinks, loadBilling, syncAgeProfile]
  );

  useEffect(() => {
    supabaseBrowser.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAccessToken(data.session?.access_token ?? null);
      setAuthChecked(true);
      if (data.session?.user && data.session.access_token) {
        syncSessionWithAal(data.session.user.id, data.session.access_token);
      } else {
        setAuthModalOpen(true);
      }
    });

    const { data: listener } = supabaseBrowser.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setAccessToken(session?.access_token ?? null);
      setAuthChecked(true);
      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("recovery");
        setAuthError("");
        setAuthPassword("");
        setAuthModalOpen(true);
        return;
      }
      if (session?.user && session.access_token) {
        syncSessionWithAal(session.user.id, session.access_token);
      } else {
        setMyLinks([]);
        setFreeRemaining(1);
        setNormalCredits(0);
        setMemeCredits(0);
        setUnlimitedFree(false);
        setSavedIsAdult(null);
        setMfaRequired(false);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, [syncSessionWithAal]);

  useEffect(() => {
    const triggerBlackout = (durationMs = 2000) => {
      setScreenBlocked(true);
      if (blockTimerRef.current !== null) {
        window.clearTimeout(blockTimerRef.current);
      }
      blockTimerRef.current = window.setTimeout(() => {
        if (!document.hidden && document.hasFocus()) {
          setScreenBlocked(false);
        }
        blockTimerRef.current = null;
      }, durationMs);
    };

    const handleKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const isPrintScreen = e.key === "PrintScreen" || e.code === "PrintScreen";
      const isScreenshotShortcut =
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        (key === "s" || key === "3" || key === "4" || key === "5" || key === "r");
      const isPrintShortcut = (e.ctrlKey || e.metaKey) && key === "p";

      if (isPrintScreen || isScreenshotShortcut || isPrintShortcut) {
        if (isPrintScreen || isPrintShortcut) {
          e.preventDefault();
        }
        triggerBlackout(2200);
        if (isPrintScreen && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText("").catch(() => {});
        }
      }
    };

    const handleBlur = () => {
      if (!payModalOpen) {
        setScreenBlocked(true);
      }
    };

    const handleFocus = () => {
      if (!document.hidden && blockTimerRef.current === null) {
        setScreenBlocked(false);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        setScreenBlocked(true);
      } else if (document.hasFocus() && blockTimerRef.current === null) {
        setScreenBlocked(false);
      }
    };

    window.addEventListener("keydown", handleKey, true);
    window.addEventListener("keyup", handleKey, true);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("keydown", handleKey, true);
      window.removeEventListener("keyup", handleKey, true);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (blockTimerRef.current !== null) {
        window.clearTimeout(blockTimerRef.current);
      }
    };
  }, [payModalOpen]);

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    try {
      if (localStorage.getItem("qr_studio_terms_accepted") === "1") {
        setTermsAccepted(true);
      }
      const savedAge = localStorage.getItem("qr_studio_is_adult");
      if (savedAge === "yes" || savedAge === "no") {
        setAgeChoice(savedAge);
      }
      const storedCountry = localStorage.getItem("qr_studio_country");
      if (storedCountry) {
        setCountryChoice(storedCountry);
      }
      const savedConsent = localStorage.getItem("qr_studio_cookie_consent");
      if (savedConsent !== "accepted" && savedConsent !== "declined") {
        setShowStorageNotice(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("qr_studio_theme", next);
    } catch {
      // Ignore storage errors
    }
  }

  const loadMfaStatus = useCallback(async () => {
    try {
      const { data } = await supabaseBrowser.auth.mfa.listFactors();
      const verified = data?.totp?.find((f) => f.status === "verified");
      setMfaEnabled(Boolean(verified));
      setMfaFactorId(verified?.id ?? null);
    } catch {
      // Ignore if MFA not enabled on project
    }
  }, []);

  useEffect(() => {
    if (user) loadMfaStatus();
    else {
      setMfaEnabled(false);
      setMfaFactorId(null);
    }
  }, [user, loadMfaStatus]);

  async function handleStart2fa() {
    setMfaError("");
    setMfaCode("");
    setMfaBusy(true);
    try {
      const { data, error } = await supabaseBrowser.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "QR Studio Authenticator",
      });
      if (error || !data) throw error ?? new Error("Could not start 2FA enrollment.");
      setMfaFactorId(data.id);
      setMfaQrSvg(data.totp.qr_code);
      setMfaSecret(data.totp.secret);

      const { data: chData, error: chErr } = await supabaseBrowser.auth.mfa.challenge({
        factorId: data.id,
      });
      if (chErr || !chData) throw chErr ?? new Error("Could not create 2FA challenge.");
      setMfaChallengeId(chData.id);
      setMfaModalOpen(true);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not enable 2FA.",
        "error"
      );
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleVerify2fa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaFactorId || !mfaChallengeId) return;
    setMfaError("");
    setMfaBusy(true);
    try {
      const { error } = await supabaseBrowser.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: mfaChallengeId,
        code: mfaCode.trim(),
      });
      if (error) throw error;
      setMfaEnabled(true);
      setMfaModalOpen(false);
      pushToast("Two-factor authentication enabled!", "success");
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : "Invalid 6-digit code.");
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleDisable2fa() {
    if (!mfaFactorId) return;
    if (!window.confirm("Disable two-factor authentication for your account?")) return;
    setMfaBusy(true);
    try {
      const { error } = await supabaseBrowser.auth.mfa.unenroll({ factorId: mfaFactorId });
      if (error) throw error;
      setMfaEnabled(false);
      setMfaFactorId(null);
      pushToast("Two-factor authentication disabled.", "info");
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Could not disable 2FA.",
        "error"
      );
    } finally {
      setMfaBusy(false);
    }
  }

  useEffect(() => {
    if (!authModalOpen && !payModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (payModalOpen) setPayModalOpen(false);
        else if (authModalOpen && !mfaRequired) setAuthModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authModalOpen, payModalOpen, mfaRequired]);

  async function handleOAuth(provider: "google" | "github") {
    if (!termsAccepted) {
      setAuthError("Please accept the Terms & Conditions and Privacy Policy first.");
      return;
    }
    if (!ageChoice) {
      setAuthError("Please select whether you are 18+ or under 18.");
      return;
    }
    if (!countryChoice) {
      setAuthError("Please select your country.");
      return;
    }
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
    if (authMode !== "recovery" && authMode !== "mfa_verify") {
      if (!termsAccepted) {
        setAuthError("Please accept the Terms & Conditions and Privacy Policy first.");
        return;
      }
      if (!ageChoice) {
        setAuthError("Please select whether you are 18+ or under 18.");
        return;
      }
      if (!countryChoice) {
        setAuthError("Please select your country.");
        return;
      }
    }
    setAuthError("");
    setAuthBusy(true);
    try {
      if (authMode === "mfa_verify") {
        const { data: factorsData, error: listErr } = await supabaseBrowser.auth.mfa.listFactors();
        if (listErr) throw listErr;
        const totpFactor = factorsData?.totp?.find((f) => f.status === "verified");
        if (!totpFactor) throw new Error("No verified authenticator factor found.");

        const { error: verifyErr } = await supabaseBrowser.auth.mfa.challengeAndVerify({
          factorId: totpFactor.id,
          code: mfaCode.trim(),
        });
        if (verifyErr) throw verifyErr;

        setMfaRequired(false);
        setAuthMode("signin");
        setMfaCode("");
        setAuthModalOpen(false);
        flashStatus("Two-factor verification complete!", "success");
        const { data: sessData } = await supabaseBrowser.auth.getSession();
        if (sessData.session?.user && sessData.session.access_token) {
          setAccessToken(sessData.session.access_token);
          loadMyLinks(sessData.session.user.id);
          loadBilling(sessData.session.access_token);
        }
      } else if (authMode === "recovery") {
        const { error } = await supabaseBrowser.auth.updateUser({ password: authPassword });
        if (error) throw error;
        flashStatus("Password updated!");
        setAuthMode("signin");
        setAuthPassword("");
        setAuthModalOpen(false);
      } else if (authMode === "signup") {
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

  async function handleResetPassword() {
    if (!authEmail.trim()) {
      setAuthError("Enter your email address first to reset your password.");
      return;
    }
    setAuthError("");
    setAuthBusy(true);
    try {
      const { error } = await supabaseBrowser.auth.resetPasswordForEmail(authEmail.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) throw error;
      flashStatus("Password reset link sent to your email.");
      setAuthModalOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Could not send reset email.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDeleteAccount() {
    if (!accessToken) return;
    if (!window.confirm("Permanently delete your account and all your saved dynamic links?")) {
      return;
    }
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        flashStatus(data.error || "Could not delete account.");
        return;
      }
      await supabaseBrowser.auth.signOut();
      flashStatus("Your account and saved links have been deleted.");
    } catch {
      flashStatus("Network error deleting account.");
    }
  }

  function handleDeleteLink(slug: string) {
    if (!accessToken) return;
    const removed = myLinks.find((l) => l.slug === slug);
    setMyLinks((prev) => prev.filter((l) => l.slug !== slug));

    let undone = false;
    const timer = setTimeout(async () => {
      if (undone) return;
      try {
        const res = await fetch(`/api/links?slug=${encodeURIComponent(slug)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
          if (removed) setMyLinks((prev) => [removed, ...prev]);
          const data = await res.json().catch(() => ({}));
          pushToast(data.error || "Could not delete link.", "error");
        }
      } catch {
        if (removed) setMyLinks((prev) => [removed, ...prev]);
        pushToast("Network error deleting link.", "error");
      }
    }, 5500);

    pushToast(`Deleted /r/${slug}`, "info", () => {
      undone = true;
      clearTimeout(timer);
      if (removed) setMyLinks((prev) => [removed, ...prev]);
      pushToast(`Restored /r/${slug}`, "success");
    });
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
    if (!accessToken) {
      setAuthError("");
      setAuthModalOpen(true);
      flashStatus("Please sign in to create a dynamic short link.", "info");
      return;
    }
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
    if (!accessToken) {
      setAuthError("");
      setAuthModalOpen(true);
      flashStatus("Please sign in to upload and host media.", "info");
      return;
    }
    const fileType = resolveMediaMime(file);
    setIsUploadingTargetImg(true);
    setStatusMsg("Preparing direct upload...");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const metaRes = await fetch("/api/upload", {
        method: "POST",
        headers,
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

  function detectMemePlacement(img: HTMLImageElement): {
    dataUrl?: string;
    x: number;
    y: number;
    size: number;
    tilt: number;
    detected: "qr" | "blank" | "none";
  } {
    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;

    // 1. Scan for an existing QR code and erase/replace it
    const maxScan = 900;
    const scanScale = Math.min(1, maxScan / Math.max(natW, natH));
    const scanW = Math.max(1, Math.round(natW * scanScale));
    const scanH = Math.max(1, Math.round(natH * scanScale));
    const scanCanvas = document.createElement("canvas");
    scanCanvas.width = scanW;
    scanCanvas.height = scanH;
    const scanCtx = scanCanvas.getContext("2d");
    if (scanCtx) {
      scanCtx.drawImage(img, 0, 0, scanW, scanH);
      const scanData = scanCtx.getImageData(0, 0, scanW, scanH);
      const foundQr = jsQR(scanData.data, scanW, scanH);
      if (foundQr) {
        const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } =
          foundQr.location;
        const cx =
          (topLeftCorner.x + topRightCorner.x + bottomRightCorner.x + bottomLeftCorner.x) / 4;
        const cy =
          (topLeftCorner.y + topRightCorner.y + bottomRightCorner.y + bottomLeftCorner.y) / 4;
        const topW = Math.hypot(
          topRightCorner.x - topLeftCorner.x,
          topRightCorner.y - topLeftCorner.y
        );
        const leftH = Math.hypot(
          bottomLeftCorner.x - topLeftCorner.x,
          bottomLeftCorner.y - topLeftCorner.y
        );
        const side = Math.max(topW, leftH);
        const angleRad = Math.atan2(
          topRightCorner.y - topLeftCorner.y,
          topRightCorner.x - topLeftCorner.x
        );
        const tilt = Math.max(-45, Math.min(45, Math.round((angleRad * 180) / Math.PI)));
        const x = Math.max(10, Math.min(90, Math.round((cx / scanW) * 100)));
        const y = Math.max(10, Math.min(90, Math.round((cy / scanH) * 100)));
        const size = Math.max(14, Math.min(65, Math.round((side / scanW) * 106)));

        // Paint over the old QR on a full-resolution canvas so the new QR cleanly replaces it
        const fullCanvas = document.createElement("canvas");
        fullCanvas.width = natW;
        fullCanvas.height = natH;
        const fullCtx = fullCanvas.getContext("2d");
        let patchedUrl: string | undefined;
        if (fullCtx) {
          fullCtx.drawImage(img, 0, 0, natW, natH);
          const invScale = 1 / scanScale;
          const pad = 1.08;
          const corners = [
            topLeftCorner,
            topRightCorner,
            bottomRightCorner,
            bottomLeftCorner,
          ].map((pt) => ({
            x: (cx + (pt.x - cx) * pad) * invScale,
            y: (cy + (pt.y - cy) * pad) * invScale,
          }));
          fullCtx.fillStyle = "#ffffff";
          fullCtx.beginPath();
          fullCtx.moveTo(corners[0].x, corners[0].y);
          fullCtx.lineTo(corners[1].x, corners[1].y);
          fullCtx.lineTo(corners[2].x, corners[2].y);
          fullCtx.lineTo(corners[3].x, corners[3].y);
          fullCtx.closePath();
          fullCtx.fill();
          patchedUrl = fullCanvas.toDataURL("image/png");
        }
        return { dataUrl: patchedUrl, x, y, size, tilt, detected: "qr" };
      }
    }

    // 2. Otherwise detect an enclosed/semi-enclosed blank white card region
    const maxDet = 220;
    const detScale = Math.min(1, maxDet / Math.max(natW, natH));
    const detW = Math.max(1, Math.round(natW * detScale));
    const detH = Math.max(1, Math.round(natH * detScale));
    const detCanvas = document.createElement("canvas");
    detCanvas.width = detW;
    detCanvas.height = detH;
    const detCtx = detCanvas.getContext("2d");
    if (detCtx) {
      detCtx.drawImage(img, 0, 0, detW, detH);
      const { data } = detCtx.getImageData(0, 0, detW, detH);
      const total = detW * detH;
      const isOuterPixel = new Uint8Array(total);
      const isCardPixel = new Uint8Array(total);
      for (let i = 0; i < total; i++) {
        const idx = i * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        if (a >= 200 && minC >= 246 && maxC - minC <= 8) {
          isOuterPixel[i] = 1;
        }
        if (a >= 200 && minC >= 232 && maxC - minC <= 24) {
          isCardPixel[i] = 1;
        }
      }

      // Flood-fill pure-white outer background from top & upper-side borders
      // so thin cream/gray card borders act as a wall separating the card from the background
      const outerBg = new Uint8Array(total);
      const queue = new Int32Array(total);
      let head = 0;
      let tail = 0;
      const pushOuter = (p: number) => {
        if (isOuterPixel[p] && !outerBg[p]) {
          outerBg[p] = 1;
          queue[tail++] = p;
        }
      };
      for (let x = 0; x < detW; x++) pushOuter(x);
      for (let y = 0; y < Math.floor(detH * 0.45); y++) {
        pushOuter(y * detW);
        pushOuter(y * detW + (detW - 1));
      }
      while (head < tail) {
        const p = queue[head++];
        const px = p % detW;
        const py = (p - px) / detW;
        if (px > 0) pushOuter(p - 1);
        if (px < detW - 1) pushOuter(p + 1);
        if (py > 0) pushOuter(p - detW);
        if (py < detH - 1) pushOuter(p + detW);
      }

      const visited = new Uint8Array(total);
      let bestScore = 0;
      let bestBox: { minX: number; minY: number; maxX: number; maxY: number } | null = null;

      for (let i = 0; i < total; i++) {
        if (!isCardPixel[i] || outerBg[i] || visited[i]) continue;
        let qh = 0;
        let qt = 0;
        visited[i] = 1;
        queue[qt++] = i;
        let minX = detW;
        let maxX = 0;
        let minY = detH;
        let maxY = 0;
        while (qh < qt) {
          const p = queue[qh++];
          const px = p % detW;
          const py = (p - px) / detW;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          if (px > 0) {
            const n = p - 1;
            if (isCardPixel[n] && !outerBg[n] && !visited[n]) {
              visited[n] = 1;
              queue[qt++] = n;
            }
          }
          if (px < detW - 1) {
            const n = p + 1;
            if (isCardPixel[n] && !outerBg[n] && !visited[n]) {
              visited[n] = 1;
              queue[qt++] = n;
            }
          }
          if (py > 0) {
            const n = p - detW;
            if (isCardPixel[n] && !outerBg[n] && !visited[n]) {
              visited[n] = 1;
              queue[qt++] = n;
            }
          }
          if (py < detH - 1) {
            const n = p + detW;
            if (isCardPixel[n] && !outerBg[n] && !visited[n]) {
              visited[n] = 1;
              queue[qt++] = n;
            }
          }
        }
        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        if (qt < total * 0.02 || bw < 10 || bh < 10) continue;
        const fillRatio = qt / (bw * bh);
        const aspect = Math.min(bw, bh) / Math.max(bw, bh);
        if (fillRatio < 0.45 || aspect < 0.45) continue;
        const score = qt * fillRatio * aspect;
        if (score > bestScore) {
          bestScore = score;
          bestBox = { minX, minY, maxX, maxY };
        }
      }

      if (bestBox) {
        const bw = bestBox.maxX - bestBox.minX + 1;
        const bh = bestBox.maxY - bestBox.minY + 1;
        const x = Math.max(10, Math.min(90, Math.round((((bestBox.minX + bestBox.maxX) / 2) / detW) * 100)));
        const y = Math.max(10, Math.min(90, Math.round((((bestBox.minY + bestBox.maxY) / 2) / detH) * 100)));
        const size = Math.max(15, Math.min(60, Math.round((Math.min(bw, bh) / detW) * 86)));
        return { x, y, size, tilt: 0, detected: "blank" };
      }
    }

    return { x: 50, y: 64, size: 34, tilt: 0, detected: "none" };
  }

  function handleCustomMemeFile(file: File) {
    if (!file.type.startsWith("image/")) {
      flashStatus("Please choose a valid meme image (PNG, JPG, WebP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const rawUrl = String(ev.target?.result || "");
      if (!rawUrl) return;
      try {
        const img = await loadHtmlImage(rawUrl);
        const placement = detectMemePlacement(img);
        setCustomMemeUrl(placement.dataUrl || rawUrl);
        setMemeTemplate("custom");
        setMemeQrX(placement.x);
        setMemeQrY(placement.y);
        setMemeQrSize(placement.size);
        setMemeQrTilt(placement.tilt);
        if (placement.detected === "qr") {
          setMemeHeadline("");
          pushToast("Existing QR detected and replaced with your QR!", "success");
        } else if (placement.detected === "blank") {
          setMemeHeadline("");
          pushToast("Blank card space detected — your QR was placed automatically!", "success");
        } else {
          setMemeHeadline("Scan Here");
          setMemeHeadlineColor("#111827");
          setMemeHeadlineY(14);
        }
      } catch {
        setCustomMemeUrl(rawUrl);
        selectMemePreset("custom");
      }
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
      const memeLabel = frameText.trim();
      const showMemeLabel = frameStyle !== "none" || memeLabel.length > 0;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((memeQrTilt * Math.PI) / 180);
      if (frameStyle !== "none") {
        const pad = Math.round(qrPx * 0.06);
        const lblH = Math.round(qrPx * 0.22);
        ctx.fillStyle = frameStyle === "banner" ? fgColor : "#ffffff";
        ctx.fillRect(-qrPx / 2 - pad, -qrPx / 2 - pad, qrPx + pad * 2, qrPx + pad + lblH);
        if (frameStyle === "card") {
          ctx.lineWidth = Math.max(2, Math.round(qrPx * 0.025));
          ctx.strokeStyle = fgColor;
          ctx.strokeRect(-qrPx / 2 - pad, -qrPx / 2 - pad, qrPx + pad * 2, qrPx + pad + lblH);
        }
      }
      ctx.drawImage(qrBitmap, -qrPx / 2, -qrPx / 2, qrPx, qrPx);
      if (showMemeLabel) {
        const text = (memeLabel || "SCAN ME").toUpperCase();
        ctx.fillStyle = frameStyle === "banner" ? "#ffffff" : fgColor;
        ctx.font = `700 ${Math.max(12, Math.round(qrPx * 0.12))}px Inter, Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, 0, qrPx / 2 + Math.round(qrPx * 0.11));
      }
      ctx.restore();

      return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
    }

    const exportQr = new QRCodeStyling(buildOptions(exportSize, "canvas"));
    const rawBlob = (await exportQr.getRawData("png")) as Blob;
    const trimmedLabel = frameText.trim();
    if (frameStyle === "none" && !trimmedLabel) return rawBlob;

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
    ctx.fillStyle =
      frameStyle === "banner" ? fgColor : frameStyle === "card" ? "#ffffff" : bgColor;
    ctx.fill();

    if (frameStyle === "card") {
      const strokeW = Math.max(4, Math.round(exportSize * 0.012));
      drawRoundRect(strokeW / 2, strokeW / 2, totalW - strokeW, totalH - strokeW, radius);
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = fgColor;
      ctx.stroke();
    }

    ctx.drawImage(qrBitmap, pad, pad, exportSize, exportSize);
    const label = (trimmedLabel || "SCAN ME").toUpperCase();
    ctx.fillStyle = frameStyle === "banner" ? "#ffffff" : fgColor;
    ctx.font = `700 ${Math.round(exportSize * 0.055)}px Inter, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, totalW / 2, pad + exportSize + labelHeight / 2);

    return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
  }

  async function authorizeDownload(format: "png" | "svg"): Promise<boolean> {
    if (!accessToken) {
      setAuthError("");
      setAuthModalOpen(true);
      flashStatus("Please sign in or create an account to download your QR code.", "info");
      return false;
    }
    if (!FLAGS.enablePayments) {
      return true;
    }
    const kind: QrDownloadKind = hasMemeBg ? "meme" : "normal";
    try {
      const res = await fetch("/api/downloads/authorize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          kind,
          format,
          targetUrl: activeData,
          dotStyle,
          fgColor,
          bgColor,
          memeTemplate,
          memeHeadline,
        }),
      });
      const data = await res.json();
      if (res.status === 402 || !data.allowed) {
        setPendingFormat(format);
        setPayError("");
        setPayModalOpen(true);
        return false;
      }
      if (!res.ok) {
        flashStatus(data.error || "Could not authorize download.");
        return false;
      }
      setFreeRemaining(data.freeRemaining ?? 0);
      setNormalCredits(data.normalCredits ?? 0);
      setMemeCredits(data.memeCredits ?? 0);
      setUnlimitedFree(Boolean(data.unlimitedFree));
      return true;
    } catch {
      flashStatus("Network error checking download balance.");
      return false;
    }
  }

  async function executePngDownload(preRenderedBlob?: Blob) {
    const blob = preRenderedBlob ?? (await renderCompositePngBlob());
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "custom-qr-code.png";
    a.click();
    URL.revokeObjectURL(url);
    flashStatus(`Downloaded ${exportSize}×${exportSize} PNG.`);
  }

  function executeSvgDownload() {
    const exportQr = new QRCodeStyling(buildOptions(exportSize, "svg"));
    exportQr.download({ name: "custom-qr-code", extension: "svg" });
    flashStatus(
      frameStyle === "none"
        ? "Downloaded vector SVG."
        : "Downloaded vector SVG (use PNG to include outer frame)."
    );
  }

  async function handleDownloadPng() {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      let blob: Blob;
      try {
        blob = await renderCompositePngBlob();
      } catch {
        flashStatus("Could not render QR image. Please check your meme/logo image.");
        return;
      }
      const ok = await authorizeDownload("png");
      if (ok) await executePngDownload(blob);
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleDownloadSvg() {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const ok = await authorizeDownload("svg");
      if (ok) executeSvgDownload();
    } finally {
      setIsDownloading(false);
    }
  }

  function loadRazorpayScript(): Promise<boolean> {
    if (typeof window === "undefined") return Promise.resolve(false);
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve(true);
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });
  }

  async function handleBuyPack(packId: QrDownloadKind, currency: "INR" | "USD" = "INR") {
    if (!accessToken || payBusy) return;
    setPayError("");
    setPayBusy(true);
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded) {
        setPayError("Could not load Razorpay Checkout. Check your connection.");
        setPayBusy(false);
        return;
      }

      const orderRes = await fetch("/api/payments/create-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ packId, currency }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        setPayError(orderData.error || "Could not start payment.");
        setPayBusy(false);
        return;
      }

      const RazorpayCtor = (
        window as unknown as {
          Razorpay: new (opts: Record<string, unknown>) => {
            open: () => void;
            on?: (
              event: string,
              handler: (resp: { error?: { description?: string; reason?: string } }) => void
            ) => void;
          };
        }
      ).Razorpay;

      const rzp = new RazorpayCtor({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency,
        name: "QR Studio",
        description: orderData.label,
        order_id: orderData.orderId,
        prefill: { email: user?.email ?? "" },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch("/api/payments/verify", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
              },
              body: JSON.stringify(response),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              setPayError(verifyData.error || "Payment verification failed.");
              return;
            }
            setNormalCredits(verifyData.normalCredits ?? 0);
            setMemeCredits(verifyData.memeCredits ?? 0);
            setPayModalOpen(false);
            flashStatus("Payment verified! Starting your download...");

            if (pendingFormat === "png") {
              setPendingFormat(null);
              await handleDownloadPng();
            } else if (pendingFormat === "svg") {
              setPendingFormat(null);
              await handleDownloadSvg();
            }

            setReviewOrderId(response.razorpay_order_id);
            setReviewPackId(packId);
            setReviewRating(5);
            setReviewComment("");
            setReviewError("");
            setReviewModalOpen(true);
          } catch {
            setPayError("Network error verifying payment. Refresh to check your balance.");
          } finally {
            setPayBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setPayBusy(false);
            setPayError("Payment cancelled. You can try again whenever you're ready.");
          },
        },
      });
      rzp.on?.("payment.failed", (resp) => {
        setPayBusy(false);
        setPayError(
          resp?.error?.description ||
            "Payment failed. Please check your payment method and try again."
        );
      });
      rzp.open();
    } catch {
      setPayError("Network error starting Razorpay payment.");
      setPayBusy(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || reviewBusy) return;
    const trimmed = reviewComment.trim();
    if (!trimmed) {
      setReviewError("Please write a short comment before submitting.");
      return;
    }
    setReviewError("");
    setReviewBusy(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          rating: reviewRating,
          comment: trimmed,
          orderId: reviewOrderId,
          packId: reviewPackId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReviewError(data.error || "Could not submit feedback.");
        setReviewBusy(false);
        return;
      }
      setReviewModalOpen(false);
      setReviewComment("");
      pushToast("Thank you for your feedback!", "success");
    } catch {
      setReviewError("Network error submitting feedback.");
    } finally {
      setReviewBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-[#111827]">
      {screenBlocked && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[9999] flex select-none items-center justify-center bg-black text-center text-white"
        >
          <div className="px-6">
            <p className="text-sm font-semibold tracking-wide text-neutral-300">
              Screen capture &amp; preview protected
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Return focus to this window to continue using QR Studio.
            </p>
          </div>
        </div>
      )}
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
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="rounded-lg border border-[#e2e5ea] px-2.5 py-1.5 text-xs font-semibold text-[#5b6472] hover:bg-[#f1f3f5] hover:text-[#111827]"
            >
              {theme === "dark" ? "Light" : "Dark"}
            </button>
            {user ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPayError("");
                    setPayModalOpen(true);
                  }}
                  className="rounded-full bg-[#ecfdf3] px-2.5 py-1 text-xs font-semibold text-[#067647] hover:bg-[#d1fae5]"
                >
                  {unlimitedFree
                    ? "Unlimited Free"
                    : freeRemaining > 0
                    ? "1 Free Trial"
                    : `${normalCredits} Normal · ${memeCredits} Meme`}
                </button>
                <Link
                  href="/my-qrs"
                  className="rounded-lg border border-[#e2e5ea] px-2.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#f1f3f5]"
                >
                  My QRs
                </Link>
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
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-5 py-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)]">
        {/* Controls */}
        <section className="flex min-w-0 flex-col gap-4">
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
                    className="min-w-0 flex-1 rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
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
                    ["Website", "https://"],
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
                    className="min-w-0 flex-1 rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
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
              role="button"
              tabIndex={0}
              aria-label="Upload center logo image"
              onClick={() => logoInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  logoInputRef.current?.click();
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleLogoFile(f);
              }}
              className="mb-3.5 cursor-pointer rounded-xl border border-dashed border-[#cbd2dc] p-4 hover:border-[#1d4ed8] hover:bg-[#f8faff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]"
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
                  onChange={(e) => setFrameText(e.target.value)}
                  placeholder="SCAN ME"
                  className="w-full rounded-lg border border-[#e2e5ea] px-2.5 py-2 text-sm"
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
                      min={5}
                      max={95}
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
                      min={5}
                      max={95}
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
                      min={12}
                      max={75}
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
                      min={-45}
                      max={45}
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
        <aside className="min-w-0 lg:sticky lg:top-5 lg:self-start">
          <div className="min-w-0 rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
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
                <div className="flex w-full flex-col items-center">
                  <div
                    ref={memeStageRef}
                    className="relative w-full max-w-[300px] select-none overflow-hidden rounded-xl shadow-md"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeMemeSrc}
                      alt="Meme card template"
                      draggable={false}
                      className="block h-auto w-full pointer-events-none"
                    />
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
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        memeDragRef.current = {
                          mode: "move",
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: memeQrX,
                          origY: memeQrY,
                          origSize: memeQrSize,
                        };
                      }}
                      onPointerMove={(e) => {
                        const drag = memeDragRef.current;
                        const stage = memeStageRef.current;
                        if (!drag || !stage) return;
                        const rect = stage.getBoundingClientRect();
                        if (!rect.width || !rect.height) return;
                        if (drag.mode === "move") {
                          const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
                          const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;
                          setMemeQrX(Math.max(5, Math.min(95, Math.round(drag.origX + dxPct))));
                          setMemeQrY(Math.max(5, Math.min(95, Math.round(drag.origY + dyPct))));
                        } else {
                          const deltaPct = ((e.clientX - drag.startX) / rect.width) * 100 * 2;
                          setMemeQrSize(
                            Math.max(12, Math.min(75, Math.round(drag.origSize + deltaPct)))
                          );
                        }
                      }}
                      onPointerUp={(e) => {
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                        memeDragRef.current = null;
                      }}
                      onPointerCancel={() => {
                        memeDragRef.current = null;
                      }}
                      className="group absolute touch-none cursor-grab rounded-sm ring-1 ring-transparent transition hover:ring-2 hover:ring-[#1d4ed8]/80 active:cursor-grabbing active:ring-2 active:ring-[#1d4ed8]"
                      style={{
                        left: `${memeQrX}%`,
                        top: `${memeQrY}%`,
                        width: `${memeQrSize}%`,
                        transform: `translate(-50%, -50%) rotate(${memeQrTilt}deg)`,
                      }}
                      title="Drag to move QR code"
                    >
                      <div
                        className="pointer-events-none flex flex-col items-center rounded-md"
                        style={
                          frameStyle === "banner"
                            ? { background: fgColor, padding: "4px 4px 0" }
                            : frameStyle === "card"
                            ? { background: "#ffffff", border: `2px solid ${fgColor}`, padding: "4px 4px 0" }
                            : undefined
                        }
                      >
                        <div
                          ref={containerRef}
                          className="w-full [&>canvas]:block [&>canvas]:h-auto [&>canvas]:w-full [&>canvas]:rounded-sm"
                        />
                        {(frameStyle !== "none" || frameText.trim().length > 0) && (
                          <div
                            className={`w-full text-center text-[10px] font-bold tracking-wider ${
                              frameStyle === "none" ? "pt-1" : "py-1"
                            }`}
                            style={{ color: frameStyle === "banner" ? "#ffffff" : fgColor }}
                          >
                            {(frameText.trim() || "SCAN ME").toUpperCase()}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label="Drag to resize QR code"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          const parent = e.currentTarget.parentElement;
                          parent?.setPointerCapture(e.pointerId);
                          memeDragRef.current = {
                            mode: "resize",
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: memeQrX,
                            origY: memeQrY,
                            origSize: memeQrSize,
                          };
                        }}
                        className="absolute -bottom-2 -right-2 grid h-5 w-5 cursor-nwse-resize place-items-center rounded-full border border-white bg-[#1d4ed8] text-[10px] font-bold text-white opacity-90 shadow-sm sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        ↘
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-[#5b6472]">
                    Drag the QR code to move it, or drag the blue corner handle to resize.
                  </p>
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
                  {(frameStyle !== "none" || frameText.trim().length > 0) && (
                    <div
                      className={`w-full text-center text-sm font-bold tracking-widest ${
                        frameStyle === "none" ? "pt-2" : "py-2.5"
                      }`}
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
                disabled={isDownloading}
                onClick={handleDownloadPng}
                className="rounded-lg bg-[#1d4ed8] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#1e40af] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8] focus-visible:ring-offset-2 disabled:opacity-50"
              >
                {isDownloading ? "Preparing..." : "Download PNG"}
              </button>
              <button
                type="button"
                disabled={isDownloading}
                onClick={handleDownloadSvg}
                className="rounded-lg bg-[#111827] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#1f2937] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-2 disabled:opacity-50"
              >
                {isDownloading ? "Preparing..." : "Download SVG"}
              </button>
            </div>

            <p className="mt-2.5 min-h-[18px] text-center text-xs text-[#5b6472]" role="status">
              {statusMsg}
            </p>
          </div>

          {user && (
            <div className="mt-4 rounded-2xl border border-[#e2e5ea] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">My Dynamic Links</h3>
                  {savedIsAdult !== null && (
                    <span className="rounded-full bg-[#f1f3f5] px-2 py-0.5 text-[11px] font-semibold text-[#5b6472]">
                      {savedIsAdult ? "18+" : "Under 18"}
                    </span>
                  )}
                  {savedCountry && (
                    <span className="rounded-full bg-[#f1f3f5] px-2 py-0.5 text-[11px] font-semibold text-[#5b6472]">
                      {savedCountry}
                    </span>
                  )}
                </div>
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
                          <button
                            type="button"
                            onClick={() => handleDeleteLink(item.slug)}
                            className="font-medium text-[#dc2626] hover:underline"
                          >
                            Delete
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
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e5ea] pt-3">
                <button
                  type="button"
                  disabled={mfaBusy}
                  onClick={mfaEnabled ? handleDisable2fa : handleStart2fa}
                  className="text-xs font-medium text-[#1d4ed8] hover:underline disabled:opacity-50"
                >
                  {mfaEnabled ? "Disable 2FA (Enabled)" : "Enable 2FA (Authenticator)"}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  className="text-xs font-medium text-[#dc2626] hover:underline"
                >
                  Delete My Account &amp; Saved Links
                </button>
              </div>
            </div>
          )}
        </aside>
      </main>

      <footer className="border-t border-[#e2e5ea] bg-white py-5 text-xs text-[#5b6472]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5">
          <span>QR Studio</span>
          <nav aria-label="Legal and support" className="flex flex-wrap gap-4">
            <Link href="/privacy" className="hover:text-[#111827] hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-[#111827] hover:underline">
              Terms
            </Link>
            <Link href="/refund-policy" className="hover:text-[#111827] hover:underline">
              Refund Policy
            </Link>
            <Link href="/cookies" className="hover:text-[#111827] hover:underline">
              Cookies &amp; Storage
            </Link>
            <button
              type="button"
              onClick={() => setShowStorageNotice(true)}
              className="hover:text-[#111827] hover:underline"
            >
              Cookie Preferences
            </button>
            <Link href="/contact" className="hover:text-[#111827] hover:underline">
              Contact
            </Link>
          </nav>
        </div>
      </footer>

      {showStorageNotice && (
        <div
          role="region"
          aria-label="Cookie and storage preferences"
          className="fixed bottom-4 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 flex-col justify-between gap-4 rounded-2xl border border-[#e2e5ea] bg-white p-5 text-sm text-[#374151] shadow-2xl sm:flex-row sm:items-center"
        >
          <div className="min-w-[240px] flex-1 space-y-1">
            <p className="text-base font-bold text-[#111827]">Cookie &amp; Storage Preferences</p>
            <p className="text-sm leading-5">
              QR Studio uses essential browser storage for sign-in sessions and security. Allow optional preference cookies?{" "}
              <Link href="/cookies" className="font-semibold text-[#1d4ed8] hover:underline">
                Learn more
              </Link>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowStorageNotice(false);
                try {
                  localStorage.setItem("qr_studio_cookie_consent", "declined");
                } catch {
                  // Ignore storage errors
                }
              }}
              className="rounded-xl border border-[#e2e5ea] bg-white px-4 py-2.5 text-sm font-semibold text-[#374151] hover:bg-[#f1f3f5]"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => {
                setShowStorageNotice(false);
                try {
                  localStorage.setItem("qr_studio_cookie_consent", "accepted");
                } catch {
                  // Ignore storage errors
                }
              }}
              className="rounded-xl bg-[#111827] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1f2937]"
            >
              Accept
            </button>
          </div>
        </div>
      )}

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed right-4 top-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role="status"
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg ${
                t.variant === "error"
                  ? "border-[#fecaca] bg-[#fef2f2] text-[#991b1b]"
                  : t.variant === "success"
                  ? "border-[#bbf7d0] bg-[#ecfdf3] text-[#065f46]"
                  : t.variant === "warning"
                  ? "border-[#fde68a] bg-[#fffbeb] text-[#92400e]"
                  : "border-[#e2e5ea] bg-white text-[#111827]"
              }`}
            >
              <span className="flex-1">{t.message}</span>
              <div className="flex shrink-0 items-center gap-2">
                {t.onUndo && (
                  <button
                    type="button"
                    onClick={() => {
                      t.onUndo?.();
                      dismissToast(t.id);
                    }}
                    className="rounded bg-[#111827] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1f2937]"
                  >
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToast(t.id)}
                  className="opacity-70 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {mfaModalOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
          onClick={() => setMfaModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mfa-modal-title"
            className="w-full max-w-sm rounded-2xl border border-[#e2e5ea] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="mfa-modal-title" className="text-base font-bold">
                Set Up Two-Factor Auth (2FA)
              </h2>
              <button
                type="button"
                aria-label="Close 2FA modal"
                onClick={() => setMfaModalOpen(false)}
                className="text-sm text-[#5b6472] hover:text-[#111827]"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-[#5b6472]">
              Scan this QR code with Google Authenticator or Authy, then enter the 6-digit code below.
            </p>
            {mfaQrSvg && (
              <div className="my-3 grid place-items-center rounded-xl border border-[#e2e5ea] bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mfaQrSvg} alt="2FA Authenticator QR Code" className="h-40 w-40" />
              </div>
            )}
            {mfaSecret && (
              <p className="mb-3 break-all rounded bg-[#f1f3f5] px-2.5 py-1.5 font-mono text-[11px] text-[#374151]">
                Manual key: {mfaSecret}
              </p>
            )}
            <form onSubmit={handleVerify2fa} className="space-y-2.5">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                placeholder="Enter 6-digit code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="w-full rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm tracking-widest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]"
              />
              {mfaError && <p className="text-xs text-[#dc2626]">{mfaError}</p>}
              <button
                type="submit"
                disabled={mfaBusy}
                className="w-full rounded-lg bg-[#1d4ed8] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1e40af] disabled:opacity-50"
              >
                {mfaBusy ? "Verifying..." : "Verify & Enable 2FA"}
              </button>
            </form>
          </div>
        </div>
      )}

      {payModalOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
          onClick={() => setPayModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pay-modal-title"
            className="w-full max-w-md rounded-2xl border border-[#e2e5ea] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="pay-modal-title" className="text-base font-bold">
                Pay to Download QR Code
              </h2>
              <button
                type="button"
                aria-label="Close payment modal"
                onClick={() => setPayModalOpen(false)}
                className="text-sm text-[#5b6472] hover:text-[#111827]"
              >
                ✕
              </button>
            </div>
            <p className="mb-4 text-xs text-[#5b6472]">
              Your 1 free trial download has been used. Choose your payment method per QR code download:
            </p>

            <div className="space-y-2.5">
              {([DOWNLOAD_PRICES[hasMemeBg ? "meme" : "normal"]] as DownloadPriceOption[]).map((opt) => (
                <div key={opt.id} className="space-y-2.5">
                  <button
                    type="button"
                    disabled={payBusy}
                    onClick={() => handleBuyPack(opt.id, "INR")}
                    className="flex w-full items-center justify-between rounded-xl border border-[#1d4ed8] bg-[#f8faff] px-4 py-3 text-left hover:bg-[#eff6ff] disabled:opacity-50"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#111827]">{opt.label}</div>
                      <div className="text-xs text-[#5b6472]">India · Razorpay (UPI, Cards, NetBanking)</div>
                    </div>
                    <span className="rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-semibold text-white">
                      Pay {opt.displayPrice}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={payBusy}
                    onClick={() => handleBuyPack(opt.id, "USD")}
                    className="flex w-full items-center justify-between rounded-xl border border-[#e2e5ea] bg-white px-4 py-3 text-left hover:border-[#1d4ed8] hover:bg-[#f8faff] disabled:opacity-50"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#111827]">{opt.label} (USD)</div>
                      <div className="text-xs text-[#5b6472]">PayPal &amp; International Cards · Razorpay USD</div>
                    </div>
                    <span className="rounded-lg bg-[#1d4ed8] px-3 py-1.5 text-xs font-semibold text-white">
                      Pay {opt.usdPrice}
                    </span>
                  </button>
                </div>
              ))}
            </div>

            {payError && <p className="mt-3 text-xs text-[#dc2626]">{payError}</p>}

            <p className="mt-4 text-[11px] text-[#5b6472]">
              By purchasing, you agree to our{" "}
              <Link href="/terms" className="underline">
                Terms
              </Link>{" "}
              and{" "}
              <Link href="/refund-policy" className="underline">
                Refund Policy
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      {reviewModalOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setReviewModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-modal-title"
            className="w-full max-w-md rounded-2xl border border-[#e2e5ea] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="review-modal-title" className="text-base font-bold text-[#111827]">
                How was your experience?
              </h2>
              <button
                type="button"
                aria-label="Close feedback modal"
                onClick={() => setReviewModalOpen(false)}
                className="rounded-md px-2 py-1 text-sm text-[#5b6472] hover:bg-[#f1f3f5] hover:text-[#111827]"
              >
                ✕
              </button>
            </div>
            <p className="mb-4 text-xs text-[#5b6472]">
              Thank you for your purchase! Share a quick rating and review to help us improve QR Studio.
            </p>

            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div>
                <span className="block text-xs font-semibold text-[#374151]">Rating</span>
                <div className="mt-1.5 flex items-center gap-2" role="group" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Rate ${star} out of 5 stars`}
                      aria-pressed={reviewRating === star}
                      onClick={() => setReviewRating(star)}
                      className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${
                        star <= reviewRating
                          ? "border-[#f59e0b] bg-[#fffbeb] text-[#b45309]"
                          : "border-[#e2e5ea] bg-white text-[#9ca3af] hover:bg-[#f8fafc]"
                      }`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ml-1 text-xs font-medium text-[#5b6472]">{reviewRating}/5</span>
                </div>
              </div>

              <div>
                <label htmlFor="review-comment" className="block text-xs font-semibold text-[#374151]">
                  Your Feedback
                </label>
                <textarea
                  id="review-comment"
                  rows={3}
                  maxLength={1000}
                  required
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Tell us what you liked or what we can improve..."
                  className="mt-1.5 w-full rounded-xl border border-[#e2e5ea] bg-white px-3 py-2 text-sm text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]"
                />
              </div>

              {reviewError && <p className="text-xs text-[#dc2626]">{reviewError}</p>}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="rounded-lg border border-[#e2e5ea] px-3.5 py-2 text-xs font-semibold text-[#374151] hover:bg-[#f1f3f5]"
                >
                  Skip
                </button>
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className="rounded-lg bg-[#111827] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f2937] disabled:opacity-50"
                >
                  {reviewBusy ? "Submitting..." : "Submit Feedback"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {(authModalOpen || (authChecked && mfaRequired)) && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!mfaRequired) setAuthModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            className="my-auto max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#e2e5ea] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="auth-modal-title" className="text-base font-bold">
                {authMode === "mfa_verify"
                  ? "Two-Factor Verification"
                  : authMode === "recovery"
                  ? "Set New Password"
                  : authMode === "signin"
                  ? "Sign in to QR Studio"
                  : "Create QR Studio Account"}
              </h2>
              {!mfaRequired && (
                <button
                  type="button"
                  aria-label="Close and explore website"
                  onClick={() => setAuthModalOpen(false)}
                  className="rounded-md px-2 py-1 text-sm text-[#5b6472] hover:bg-[#f1f3f5] hover:text-[#111827]"
                >
                  ✕
                </button>
              )}
            </div>

            {authMode !== "recovery" && authMode !== "mfa_verify" && (
              <>
                <div className="mb-3 rounded-xl border border-[#e2e5ea] bg-[#f8fafc] p-3 text-xs leading-5 text-[#374151]">
                  <label htmlFor="country-select" className="block font-semibold text-[#111827]">
                    Select Your Country
                  </label>
                  <select
                    id="country-select"
                    value={countryChoice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCountryChoice(val);
                      setAuthError("");
                      try {
                        if (val) localStorage.setItem("qr_studio_country", val);
                        else localStorage.removeItem("qr_studio_country");
                      } catch {
                        // Ignore storage errors
                      }
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[#e2e5ea] bg-white px-2.5 py-2 text-xs text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]"
                  >
                    <option value="">-- Choose your country --</option>
                    {FREE_TRIAL_COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mb-3 rounded-xl border border-[#e2e5ea] bg-[#f8fafc] p-3 text-xs leading-5 text-[#374151]">
                  <p className="font-semibold text-[#111827]">Age Verification (18+)</p>
                  <p className="mt-0.5 text-[#5b6472]">Are you 18 years or older?</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAgeChoice("yes");
                        setAuthError("");
                        try {
                          localStorage.setItem("qr_studio_is_adult", "yes");
                        } catch {
                          // Ignore storage errors
                        }
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        ageChoice === "yes"
                          ? "border-[#1d4ed8] bg-[#eff6ff] text-[#1d4ed8]"
                          : "border-[#e2e5ea] bg-white text-[#374151] hover:bg-[#f1f3f5]"
                      }`}
                    >
                      Yes, I am 18+
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAgeChoice("no");
                        setAuthError("");
                        try {
                          localStorage.setItem("qr_studio_is_adult", "no");
                        } catch {
                          // Ignore storage errors
                        }
                      }}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        ageChoice === "no"
                          ? "border-[#1d4ed8] bg-[#eff6ff] text-[#1d4ed8]"
                          : "border-[#e2e5ea] bg-white text-[#374151] hover:bg-[#f1f3f5]"
                      }`}
                    >
                      No, under 18
                    </button>
                  </div>
                </div>

                <div className="mb-4 rounded-xl border border-[#e2e5ea] bg-[#f8fafc] p-3 text-xs leading-5 text-[#374151]">
                  <p className="font-semibold text-[#111827]">Terms &amp; Conditions</p>
                  <p className="mt-1">
                    By signing in, you agree to use QR Studio lawfully, take responsibility for any links or media you upload, and acknowledge our{" "}
                    <Link href="/terms" className="font-semibold text-[#1d4ed8] hover:underline">
                      Terms &amp; Conditions
                    </Link>{" "}
                    and{" "}
                    <Link href="/privacy" className="font-semibold text-[#1d4ed8] hover:underline">
                      Privacy Policy
                    </Link>
                    .
                  </p>
                  <label className="mt-2.5 flex cursor-pointer items-start gap-2 font-medium text-[#111827]">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setTermsAccepted(checked);
                        setAuthError("");
                        try {
                          if (checked) localStorage.setItem("qr_studio_terms_accepted", "1");
                          else localStorage.removeItem("qr_studio_terms_accepted");
                        } catch {
                          // Ignore storage errors
                        }
                      }}
                      className="mt-0.5 h-4 w-4 accent-[#1d4ed8]"
                    />
                    <span>I accept the Terms &amp; Conditions and Privacy Policy</span>
                  </label>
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
              </>
            )}

            <form onSubmit={handleEmailAuth} className="space-y-3">
              {authMode === "mfa_verify" ? (
                <>
                  <p className="text-xs text-[#5b6472]">
                    Enter the 6-digit code from your authenticator app to finish signing in.
                  </p>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    placeholder="6-digit 2FA code"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="w-full rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm tracking-widest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1d4ed8]"
                  />
                </>
              ) : (
                <>
                  {authMode !== "recovery" && (
                    <input
                      type="email"
                      required
                      placeholder="Email address"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
                    />
                  )}
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder={authMode === "recovery" ? "New password (min 6 chars)" : "Password (min 6 chars)"}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-[#e2e5ea] px-3 py-2 text-sm focus:border-[#1d4ed8] focus:outline-none"
                  />
                </>
              )}
              {authError && <p className="text-xs text-[#dc2626]">{authError}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-lg bg-[#1d4ed8] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1e40af] disabled:opacity-50"
              >
                {authBusy
                  ? "Please wait..."
                  : authMode === "mfa_verify"
                  ? "Verify 2FA Code"
                  : authMode === "recovery"
                  ? "Update Password"
                  : authMode === "signin"
                  ? "Sign In"
                  : "Create Account"}
              </button>
              {authMode === "signin" && (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleResetPassword}
                  className="w-full text-center text-xs font-medium text-[#5b6472] hover:text-[#111827] hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </form>

            {authMode !== "recovery" && authMode !== "mfa_verify" && (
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
            )}
          </div>
        </div>
      )}
    </div>
  );
}
