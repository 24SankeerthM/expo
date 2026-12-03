import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Suspense } from "react";
import { IncomingCallsHost } from "@/components/incoming-calls-host";
import { FlashBanner } from "@/components/flash-banner";
import { TestModeBanner } from "@/components/test-mode-banner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Video Expo: video-first B2B expo and deal platform",
  description: "Meet verified manufacturers on video. Visit only the ones worth the trip.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <TestModeBanner />
        <SiteHeader />
        <Suspense fallback={null}>
          <FlashBanner />
        </Suspense>
        <Suspense fallback={null}>
          <IncomingCallsHost />
        </Suspense>
        <div className="flex-1">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
