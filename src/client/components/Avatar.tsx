import type { ReactNode } from 'react';
import { AVATARS, DEFAULT_AVATAR, type AvatarId } from '../../shared/catalog';

const GLYPHS: Record<string, ReactNode> = {
  flame: (
    <path
      d="M24 6c6.6 8.4 11 12.1 11 19a11 11 0 0 1-22 0c0-4.2 2.7-8.8 6.1-12.3 0 4.5 2 7.1 4.4 8.2-1.1-5.5-.6-10.5.5-14.9Z"
      fill="currentColor"
    />
  ),
  wave: (
    <>
      <path d="M8 29c4.5 0 4.5-7 9-7s4.5 7 9 7 4.5-7 9-7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <path d="M8 37c4.5 0 4.5-7 9-7s4.5 7 9 7 4.5-7 9-7" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".55" />
    </>
  ),
  leaf: (
    <>
      <path d="M11 35C11 20 21 11 37 11c0 16-9 26-26 26Z" fill="currentColor" />
      <path d="M11 35c5-9 12-16 21-21" fill="none" stroke="#0b1020" strokeWidth="2.4" strokeLinecap="round" opacity=".35" />
    </>
  ),
  bolt: <path d="M27 6 13 27h9l-3 15 15-22h-9Z" fill="currentColor" />,
  snow: (
    <>
      <path d="M24 7v34M9 15l30 18M39 15 9 33" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <path d="m18 11 6 5 6-5M18 37l6-5 6 5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  sun: (
    <>
      <circle cx="24" cy="24" r="9" fill="currentColor" />
      <path d="M24 6v5M24 37v5M6 24h5M37 24h5M11.3 11.3l3.5 3.5M33.2 33.2l3.5 3.5M36.7 11.3l-3.5 3.5M14.8 33.2l-3.5 3.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  moon: <path d="M31 7a17 17 0 1 0 10 30A17.5 17.5 0 0 1 31 7Z" fill="currentColor" />,
  blossom: (
    <>
      <circle cx="24" cy="14" r="7" fill="currentColor" />
      <circle cx="34" cy="21" r="7" fill="currentColor" opacity=".85" />
      <circle cx="30.5" cy="33" r="7" fill="currentColor" opacity=".7" />
      <circle cx="17.5" cy="33" r="7" fill="currentColor" opacity=".55" />
      <circle cx="14" cy="21" r="7" fill="currentColor" opacity=".75" />
      <circle cx="24" cy="24" r="4.5" fill="#0b1020" opacity=".45" />
    </>
  ),
};

interface AvatarProps {
  id: AvatarId | string;
  size?: number;
  className?: string;
  label?: string;
}

export function Avatar({ id, size = 48, className = '', label }: AvatarProps) {
  const meta = AVATARS.find((avatar) => avatar.id === id) ?? AVATARS[0]!;
  return (
    <span
      className={`avatar ${className}`}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 32% 24%, ${meta.from}, ${meta.to} 78%)`,
        fontSize: size,
      }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="0 0 48 48" width="68%" height="68%" aria-hidden="true">
        {GLYPHS[meta.glyph]}
      </svg>
    </span>
  );
}
