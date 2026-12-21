import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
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

// Runs synchronously before hydration to avoid flash of wrong theme/accent
const THEME_BOOTSTRAP_SCRIPT = `
try {
  var raw = localStorage.getItem('nz_ui_prefs_v1');
  var p = raw ? JSON.parse(raw) : {};
  var mode = p.theme || 'light';
  var isDark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var r = document.documentElement;
  if (isDark) r.classList.add('dark'); else r.classList.remove('dark');
  r.setAttribute('data-accent', p.accent || 'indigo');
  r.setAttribute('data-density', p.density || 'comfortable');
} catch (e) {}
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={inter.variable}
      data-accent="indigo"
      data-density="comfortable"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }}
        />
      </head>
      <body className="min-h-screen bg-[#F6F8FC] font-sans text-slate-900 antialiased dark:bg-[#090D16] dark:text-slate-100">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
