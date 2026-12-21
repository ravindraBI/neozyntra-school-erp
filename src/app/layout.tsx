import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "NeoZyntra School ERP",
  description:
    "Multi-tenant School ERP SaaS platform for academic, administrative, and subscription management.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[#F6F8FC] font-sans text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
