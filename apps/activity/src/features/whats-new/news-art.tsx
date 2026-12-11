/** The cover of a release: a gift-star on the colour of its page (the design's art is per feature, a release has many). */
export function NewsArt({ version }: { version: string }) {
  return (
    <svg className="wn-bob" width="340" height="270" viewBox="0 0 340 270" aria-hidden="true">
      <g stroke="#170b38" strokeWidth="8" strokeLinejoin="round">
        <path d="M170 18l32 66 72 9-53 50 14 72-65-36-65 36 14-72-53-50 72-9z" fill="#ffcf3f" />
        <path d="M170 58l17 36 40 5-29 28 8 40-36-20-36 20 8-40-29-28 40-5z" fill="#ff4f8b" />
      </g>
      <circle cx="40" cy="60" r="9" fill="#3fd8ff" stroke="#170b38" strokeWidth="4" />
      <circle cx="300" cy="40" r="8" fill="#fff" stroke="#170b38" strokeWidth="4" />
      <circle cx="300" cy="210" r="10" fill="#3be07a" stroke="#170b38" strokeWidth="4" />
      <text
        x="170"
        y="256"
        textAnchor="middle"
        fontSize="40"
        fill="#fff"
        stroke="#170b38"
        strokeWidth="9"
        paintOrder="stroke"
        fontFamily="Lilita One,sans-serif"
      >
        {version}
      </text>
    </svg>
  );
}
