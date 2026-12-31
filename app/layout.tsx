import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "QR Studio — Custom QR Code & Meme Card Generator",
  description:
    "Create customizable, scannability-verified QR codes and meme cards from any link, social profile, image, or video.",
  verification: {
    google: "Qq4FVIoMBtvwMfpRxp-HuCy3PFE7FnvRpF8MPgk-vzo",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('qr_studio_theme');var d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-[#f6f7f9] text-[#111827] dark:bg-black dark:text-[#f3f4f6]">
        {children}
      </body>
    </html>
  );
}
