export const FLAGS = {
  enablePayments: process.env.NEXT_PUBLIC_ENABLE_PAYMENTS !== "false",
  enableMemeCards: process.env.NEXT_PUBLIC_ENABLE_MEME_CARDS !== "false",
  enableMediaUploads: process.env.NEXT_PUBLIC_ENABLE_UPLOADS !== "false",
} as const;
