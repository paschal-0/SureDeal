import type { Metadata } from "next";
import { JetBrains_Mono, Manrope, Sora } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { ThemeToggle } from "@/app/_components/theme-toggle";
import { SignOutButton } from "@/app/_components/sign-out-button";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "SureDeal - Secure Escrow for Online Transactions",
  description:
    "SureDeal is a trusted escrow platform that protects buyers and sellers in online transactions. Pay securely, deliver confidently, and eliminate fraud.",
  keywords: [
    "escrow",
    "secure payments",
    "online transactions",
    "fraud prevention",
    "marketplace escrow",
    "Nigeria fintech",
  ],
  openGraph: {
    title: "SureDeal - Secure Escrow for Online Transactions",
    description:
      "Protect your online deals with SureDeal escrow. Funds are held securely until both parties fulfill their obligations.",
    type: "website",
    locale: "en_NG",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${sora.variable} ${manrope.variable} ${jetBrainsMono.variable} font-body antialiased`}
      >
        <Script src="/theme-init.js" strategy="beforeInteractive" />
        <ThemeToggle />
        <SignOutButton />
        {children}
      </body>
    </html>
  );
}
