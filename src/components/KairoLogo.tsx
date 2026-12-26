import {useState} from 'react';

export const KAIRO_LOGO_SRC = '/src/assets/images/kairo_k_logo_1798187933316.jpg';

interface KairoLogoProps {
  size?: number;
  glow?: 'none' | 'sm' | 'lg';
  thinking?: boolean;
  blend?: boolean;
  className?: string;
  alt?: string;
}

export function KairoLogo({
  size = 40,
  glow = 'none',
  thinking = false,
  blend = false,
  className = '',
  alt = 'Kairo AI logo',
}: KairoLogoProps) {
  const [failed, setFailed] = useState(false);

  const glowClass = thinking
    ? 'kairo-logo-thinking'
    : glow === 'lg'
      ? 'kairo-logo-glow'
      : glow === 'sm'
        ? 'kairo-logo-glow-sm'
        : '';

  if (failed) {
    return (
      <span
        style={{width: size, height: size, fontSize: Math.round(size * 0.58)}}
        className={`inline-flex shrink-0 select-none items-center justify-center rounded-xl bg-gradient-to-br from-[#7800FF] to-[#A855F7] font-display font-black text-white ${glowClass} ${className}`}
        aria-label={alt}
      >
        K
      </span>
    );
  }

  return (
    <img
      src={KAIRO_LOGO_SRC}
      alt={alt}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{width: size, height: size}}
      className={`shrink-0 select-none object-cover ${blend ? 'mix-blend-screen' : 'rounded-xl'} ${glowClass} ${className}`}
    />
  );
}
