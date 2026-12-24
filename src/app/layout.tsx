import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist } from "next/font/google";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { siteUrl } from "@/site";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap" });

const description =
  "Describe your event and get every union deadline, a risk assessment, a budget and a member FAQ. Built for Imperial College Union and Exeter Students' Guild societies.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "Society OS: approval autopilot for UK student societies", template: "%s | Society OS" },
  description,
  applicationName: "Society OS",
  openGraph: { type: "website", siteName: "Society OS", title: "Society OS", description, locale: "en_GB" },
  twitter: { card: "summary_large_image", title: "Society OS", description },
};

export const viewport: Viewport = { themeColor: "#f1f2f6", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${sans.variable} ${display.variable}`}>
      <body className="flex min-h-screen flex-col bg-paper font-sans text-ink antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-card focus:px-3 focus:py-2">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
