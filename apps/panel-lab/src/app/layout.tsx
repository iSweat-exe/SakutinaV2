import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Mêmes polices que le panneau actuel (auto-hébergées, SIL OFL) : l'identité du produit, pas la police par défaut.
const dmSans = localFont({ src: "../../../panel/src/app/fonts/DMSans-latin.woff2", variable: "--font-dm-sans", weight: "100 1000", display: "swap" });
const bricolage = localFont({ src: "../../../panel/src/app/fonts/BricolageGrotesque-latin.woff2", variable: "--font-bricolage", weight: "200 800", display: "swap" });
const jetbrains = localFont({ src: "../../../panel/src/app/fonts/JetBrainsMono-latin.woff2", variable: "--font-jetbrains", weight: "100 800", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Sakutina Lab", template: "%s · Sakutina Lab" },
  description: "Panneau expérimental (shadcn/ui), local uniquement",
};

/** Applique le thème choisi avant le premier rendu (pas d'éclair clair). Sombre tant que rien n'est choisi. */
const THEME_SCRIPT = `try{var t=localStorage.getItem("lab-theme");document.documentElement.classList.toggle("dark",t!=="light")}catch(e){document.documentElement.classList.add("dark")}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${dmSans.variable} ${bricolage.variable} ${jetbrains.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
