import localFont from "next/font/local";

// Self-hosted (SIL OFL, see the LICENSE files next to the fonts): the design system's typefaces.
export const v2Sans = localFont({
  src: "./fonts/schibsted-grotesk-latin-wght-normal.woff2",
  variable: "--font-v2-sans",
  weight: "400 900",
  display: "swap",
  adjustFontFallback: "Arial",
});

export const v2Mono = localFont({
  src: "./fonts/martian-mono-latin-wght-normal.woff2",
  variable: "--font-v2-mono",
  weight: "100 800",
  display: "swap",
});
