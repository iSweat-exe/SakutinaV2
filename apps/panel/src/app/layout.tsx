import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { PREFS_SCRIPT } from "@/v2/prefs-script";
import "./globals.css";

// Polices auto-hébergées (SIL OFL) : l'identité du produit, pas la police par défaut.
const dmSans = localFont({
  src: "./fonts/DMSans-latin.woff2",
  variable: "--font-dm-sans",
  weight: "100 1000",
  display: "swap",
  adjustFontFallback: "Arial",
});
const bricolage = localFont({
  src: "./fonts/BricolageGrotesque-latin.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
  adjustFontFallback: "Arial",
});
const jetbrains = localFont({ src: "./fonts/JetBrainsMono-latin.woff2", variable: "--font-jetbrains", weight: "100 800", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Sakutina", template: "%s · Sakutina" },
  description: "Panneau d'administration de Sakutina : sécurité, économie, communauté et jeux de votre serveur.",
};

// `cover` lets the safe-area insets be used for the fixed bars; no `maximum-scale`: pinch-zoom stays available for accessibility.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${dmSans.variable} ${bricolage.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <head>
        {/* Theme, tint, text size and motion are applied before the first paint: no flash. */}
        <script dangerouslySetInnerHTML={{ __html: PREFS_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
