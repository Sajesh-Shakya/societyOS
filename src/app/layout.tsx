import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import "./globals.css";

const sans = Instrument_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Society Ops Autopilot",
  description: "Approval readiness, risk assessment and budget planning for Imperial and Exeter student societies.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body className="min-h-screen bg-[#fbfbfc] font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
