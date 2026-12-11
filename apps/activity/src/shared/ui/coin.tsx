export function Coin({ size = 26, stroke = 3, inner = 6.5 }: { size?: number; stroke?: number; inner?: number }) {
  return (
    <svg className="coin" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="12" fill="#ffcf3f" stroke="#170b38" strokeWidth={stroke} />
      <circle cx="14" cy="14" r={inner} fill="none" stroke="#c98a00" strokeWidth={stroke - 0.5} />
    </svg>
  );
}

/** A small coin followed by an amount: wallets in lists and seats read this way. */
export function CoinAmount({
  children,
  gap = 6,
  className,
  style,
}: {
  children: React.ReactNode;
  gap?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span className={className} style={{ display: "flex", alignItems: "center", gap, ...style }}>
      <Coin size={18} stroke={3.5} inner={6} />
      {children}
    </span>
  );
}
