import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Gainsay: when the market gainsays the oracle, borrowing stops", template: "%s · Gainsay" },
  description:
    "A Reactive Network contract that compares a lending market's price feed with live Uniswap v4 pools on Base and Unichain, and pauses only the action that profits from the disagreement, on every chain, in about a second.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://gainsay-three.vercel.app"),
};

export const viewport: Viewport = { themeColor: "#0e1116" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${geist.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh bg-ink text-paper">{children}</body>
    </html>
  );
}
