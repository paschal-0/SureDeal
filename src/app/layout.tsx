import type { Metadata } from "next";
import { JetBrains_Mono, Manrope, Sora } from "next/font/google";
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
        <script
          dangerouslySetInnerHTML={{
            __html: `(() => {
              try {
                const key = 'suredeal-theme';
                const stored = localStorage.getItem(key);
                const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
                const theme = stored === 'light' || stored === 'dark' ? stored : (prefersDark ? 'dark' : 'light');
                const root = document.documentElement;
                root.classList.toggle('dark', theme === 'dark');
                root.setAttribute('data-theme', theme);
              } catch {}
            })();`,
          }}
        />
        <ThemeToggle />
        <SignOutButton />
        {children}
      </body>
    </html>
  );
}
