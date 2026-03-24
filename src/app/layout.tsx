import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "SureDeal — Secure Escrow for Online Transactions",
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
    title: "SureDeal — Secure Escrow for Online Transactions",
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
    <html lang="en" className="dark">
      <body className={`${inter.variable} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
