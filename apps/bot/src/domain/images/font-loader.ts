import type { FontFiles, FontRequest } from "@sakutina/embed-design";

/** Source of the fonts a design asks for. Never throws: a font that cannot be had is simply absent (the bundled font is drawn). */
export interface FontLoader {
  load(requests: readonly FontRequest[]): Promise<FontFiles>;
}
