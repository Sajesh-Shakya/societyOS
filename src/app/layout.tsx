import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Society Ops Autopilot",
  description: "Approval readiness, risk assessment and budget planning for Imperial and Exeter student societies.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
