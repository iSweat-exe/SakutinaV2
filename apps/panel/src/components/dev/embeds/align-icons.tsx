import type { SVGProps } from "react";

/**
 * Alignment and distribution glyphs in the style of the rest of the editor: 16 px, 1.5 px strokes, `currentColor`.
 * Hand-drawn because the icon set has none for these.
 */
function Glyph({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

export const AlignLeftIcon = () => (
  <Glyph>
    <path d="M2 2v12" />
    <rect x="4.5" y="4" width="8" height="3" rx="0.6" />
    <rect x="4.5" y="9" width="5" height="3" rx="0.6" />
  </Glyph>
);

export const AlignCenterIcon = () => (
  <Glyph>
    <path d="M8 2v12" />
    <rect x="3" y="4" width="10" height="3" rx="0.6" />
    <rect x="4.5" y="9" width="7" height="3" rx="0.6" />
  </Glyph>
);

export const AlignRightIcon = () => (
  <Glyph>
    <path d="M14 2v12" />
    <rect x="3.5" y="4" width="8" height="3" rx="0.6" />
    <rect x="6.5" y="9" width="5" height="3" rx="0.6" />
  </Glyph>
);

export const AlignTopIcon = () => (
  <Glyph>
    <path d="M2 2h12" />
    <rect x="4" y="4.5" width="3" height="8" rx="0.6" />
    <rect x="9" y="4.5" width="3" height="5" rx="0.6" />
  </Glyph>
);

export const AlignMiddleIcon = () => (
  <Glyph>
    <path d="M2 8h12" />
    <rect x="4" y="3" width="3" height="10" rx="0.6" />
    <rect x="9" y="4.5" width="3" height="7" rx="0.6" />
  </Glyph>
);

export const AlignBottomIcon = () => (
  <Glyph>
    <path d="M2 14h12" />
    <rect x="4" y="3.5" width="3" height="8" rx="0.6" />
    <rect x="9" y="6.5" width="3" height="5" rx="0.6" />
  </Glyph>
);

export const DistributeHorizontalIcon = () => (
  <Glyph>
    <path d="M2 2v12M14 2v12" />
    <rect x="6.5" y="4" width="3" height="8" rx="0.6" />
  </Glyph>
);

export const DistributeVerticalIcon = () => (
  <Glyph>
    <path d="M2 2h12M2 14h12" />
    <rect x="4" y="6.5" width="8" height="3" rx="0.6" />
  </Glyph>
);
