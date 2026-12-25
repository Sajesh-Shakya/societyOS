import type { Metadata, Viewport } from "next";
import { Geist, IBM_Plex_Mono } from "next/font/google";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { siteUrl } from "@/site";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono", display: "swap" });

const description =
  "Describe your event and get every union deadline, a risk assessment, a budget and a member FAQ. Built for Imperial College Union and Exeter Students' Guild societies.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "SocOS: approval autopilot for UK student societies", template: "%s | SocOS" },
  description,
  applicationName: "SocOS",
  openGraph: { type: "website", siteName: "SocOS", title: "SocOS", description, locale: "en_GB" },
  twitter: { card: "summary_large_image", title: "SocOS", description },
};

export const viewport: Viewport = { themeColor: "#F9FAFB", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${sans.variable} ${mono.variable}`}>
      <body className="flex min-h-screen flex-col bg-paper font-sans text-ink antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2 focus:shadow-xs">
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
