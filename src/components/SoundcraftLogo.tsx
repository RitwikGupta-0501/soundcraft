interface SoundcraftLogoProps {
  size?: number;
}

export function SoundcraftLogo({ size = 20 }: SoundcraftLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 56 56"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      {/* Amber eclipse rising above horizon */}
      <path d="M13 30 A15 15 0 0 1 43 30 Z" fill="#FFC665" />
      {/* Horizon & receding soundwave reflection bars */}
      <line x1="9" y1="33" x2="47" y2="33" stroke="#ECE1D4" strokeWidth="2.8" strokeLinecap="round" />
      <line x1="15" y1="40" x2="41" y2="40" stroke="#FFC665" strokeWidth="2.6" strokeLinecap="round" opacity="0.82" />
      <line x1="21" y1="46.5" x2="35" y2="46.5" stroke="#D4C4B0" strokeWidth="2.4" strokeLinecap="round" opacity="0.52" />
    </svg>
  );
}
