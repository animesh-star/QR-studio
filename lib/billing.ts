export type QrDownloadKind = "normal" | "meme";

export interface DownloadPriceOption {
  id: QrDownloadKind;
  label: string;
  description: string;
  credits: number;
  amountPaise: number;
  amountUsdCents: number;
  displayPrice: string;
  usdPrice: string;
}

export const DOWNLOAD_PRICES: Record<QrDownloadKind, DownloadPriceOption> = {
  normal: {
    id: "normal",
    label: "Normal QR Code Download",
    description: "1 high-res PNG or vector SVG QR download",
    credits: 1,
    amountPaise: 1000,
    amountUsdCents: 100,
    displayPrice: "₹10",
    usdPrice: "$1",
  },
  meme: {
    id: "meme",
    label: "Meme Style QR Code Download",
    description: "1 high-res printable Meme QR Card download",
    credits: 1,
    amountPaise: 2000,
    amountUsdCents: 200,
    displayPrice: "₹20",
    usdPrice: "$2",
  },
};

export const FREE_TRIAL_DOWNLOADS = 1;
