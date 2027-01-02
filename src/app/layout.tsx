import type { Metadata, Viewport } from "next";
import { DM_Sans, Inter, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import { RegisterSW } from "@/components/pwa/RegisterSW";
import { SWRProvider } from "@/components/providers/SWRProvider";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-poppins",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F3F5F9" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  applicationName: "EduZyntra",
  title: {
    default: "EduZyntra — School ERP",
    template: "%s | EduZyntra",
  },
  description:
    "EduZyntra — Multi-tenant School ERP SaaS platform for academic, administrative, and parent portal management. Powered by NeoZyntra Tech Solution.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "EduZyntra",
  },
  openGraph: {
    title: "EduZyntra — School ERP",
    description:
      "Multi-tenant School ERP platform for School Admins, Principals, Teachers & Parents. Powered by NeoZyntra Tech Solution.",
    siteName: "EduZyntra",
    type: "website",
    images: [
      {
        url: "/icons/icon-512.png?v=2",
        width: 512,
        height: 512,
        alt: "EduZyntra logo",
      },
    ],
  },
  icons: {
    icon: [
      { url: "/favicon.ico?v=2", sizes: "any" },
      { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: "/favicon.ico?v=2" }],
    apple: [
      {
        url: "/icons/apple-touch-icon.png?v=2",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

// Runs synchronously before hydration to avoid flash of wrong theme, font, accent, or density
const THEME_BOOTSTRAP_SCRIPT = `
try {
  var raw = localStorage.getItem('nz_ui_prefs_v1');
  var p = raw ? JSON.parse(raw) : {};
  var mode = p.theme || 'light';
  var isDark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var r = document.documentElement;
  if (isDark) r.classList.add('dark'); else r.classList.remove('dark');
  var accent = p.accent || 'indigo';
  var allowedAccents = ['indigo','blue','emerald','teal','rose','amber','slate'];
  if (allowedAccents.indexOf(accent) === -1) accent = 'indigo';
  r.setAttribute('data-accent', accent);
  r.setAttribute('data-vibrancy', p.vibrancy === 'minimal' ? 'minimal' : 'vibrant');
  r.setAttribute('data-sidebar-theme', p.sidebarTheme === 'dark' ? 'dark' : 'match');
  var font = p.fontFamily || 'inter';
  var allowedFonts = ['inter','plus-jakarta-sans','poppins','dm-sans','system'];
  if (allowedFonts.indexOf(font) === -1) font = 'inter';
  r.setAttribute('data-font', font);
  r.setAttribute('data-density', p.density === 'compact' ? 'compact' : 'comfortable');
  r.setAttribute('data-card-style', p.cardStyle === 'flat' ? 'flat' : 'elevated');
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
      className={`${inter.variable} ${plusJakartaSans.variable} ${poppins.variable} ${dmSans.variable}`}
      data-accent="indigo"
      data-vibrancy="vibrant"
      data-sidebar-theme="match"
      data-font="inter"
      data-density="comfortable"
      data-card-style="elevated"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }}
        />
      </head>
      <body className="min-h-screen bg-[var(--surface-canvas)] font-sans text-[var(--text-primary)] antialiased transition-colors duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)]">
        <ThemeProvider>
          <SWRProvider>{children}</SWRProvider>
        </ThemeProvider>
        <RegisterSW />
      </body>
    </html>
  );
}
