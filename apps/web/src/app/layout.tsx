import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import AppShell from "@/components/AppShell";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "RouteShare — 24/7 Peer-to-Peer Intracity & Intercity Ride-Sharing",
  description: "Share empty seats along real street corridors with dual-sided KYC and night-safety telemetry.",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={jakarta.className}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
