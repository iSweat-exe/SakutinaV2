import localFont from "next/font/local";

/** The engine draws every text with Geist; the editor uses the very same font file so text previews line up. */
export const geist = localFont({
  src: "../../../../../../packages/native/assets/Geist-Regular.ttf",
  variable: "--font-geist",
  display: "swap",
});
