import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], weight: ["300", "400", "500", "700"], variable: "--font-geist", display: "swap" });
const atkinson = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-atkinson", display: "swap" });

export const metadata: Metadata = {
  title: "Nana — Ask. Learn. Trade.",
  description: "Trade prediction markets and simple perps on Solana by talking to Claude or ChatGPT. Practise free with demo money.",
};

export const viewport: Viewport = { themeColor: "#070708", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${atkinson.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
