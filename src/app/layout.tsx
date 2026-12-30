import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { RegisterSW } from "@/components/pwa/RegisterSW";
import { SWRProvider } from "@/components/providers/SWRProvider";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F7F7" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "NeoZyntra School ERP",
  description:
    "Multi-tenant School ERP SaaS platform for academic, administrative, and subscription management.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "NeoZyntra",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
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
      <body className="min-h-screen bg-[#F7F7F7] font-sans text-[#171717] antialiased transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] dark:bg-[#0A0A0A] dark:text-[#F5F5F5]">
        <ThemeProvider>
          <SWRProvider>{children}</SWRProvider>
        </ThemeProvider>
        <RegisterSW />
      </body>
    </html>
  );
}
