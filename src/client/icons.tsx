import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'spark'
  | 'sword'
  | 'home'
  | 'user'
  | 'settings'
  | 'logout'
  | 'shield'
  | 'key'
  | 'eye'
  | 'eye-off'
  | 'copy'
  | 'download'
  | 'check'
  | 'alert'
  | 'arrow-right'
  | 'arrow-left'
  | 'lock'
  | 'chart'
  | 'book'
  | 'crown'
  | 'monitor'
  | 'trash'
  | 'map'
  | 'refresh'
  | 'info'
  | 'star'
  | 'users'
  | 'clock'
  | 'trophy';

const PATHS: Record<IconName, ReactNode> = {
  spark: (
    <>
      <path d="M12 2.5 14.2 8.2 20 10.4l-5.8 2.2L12 18.4l-2.2-5.8L4 10.4l5.8-2.2Z" />
      <path d="M18.6 15.4 19.5 18l2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9Z" />
    </>
  ),
  sword: (
    <>
      <path d="m14.2 4.4 5.4 5.4L9 20.4H3.6v-5.4Z" />
      <path d="m12.1 6.5 5.4 5.4M3.6 20.4l4.1-4.1" />
    </>
  ),
  home: (
    <>
      <path d="m3 10.8 9-7.3 9 7.3V21h-6v-6H9v6H3Z" />
      <path d="M9 21v-6h6v6" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21c.7-4 3.6-6 7.5-6s6.8 2 7.5 6" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21h-4v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3v-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V3h4v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.1v4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H5v16h5" />
      <path d="M14 8l4 4-4 4M9 12h9" />
    </>
  ),
  shield: (
    <>
      <path d="M12 2.8 20 6v6.2c0 4.8-3.2 7.9-8 9.2-4.8-1.3-8-4.4-8-9.2V6Z" />
      <path d="m8.6 12 2.3 2.3 4.7-4.7" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="8" r="4" />
      <path d="m10.8 10.8 8.4 8.4M16 16l2.3-2.3M18.2 18.2l2.3-2.3" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  'eye-off': (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 6.1A10.8 10.8 0 0 1 12 6c6 0 9.5 6 9.5 6a15.6 15.6 0 0 1-3.2 3.8M6.6 6.6A15.8 15.8 0 0 0 2.5 12S6 18 12 18a10 10 0 0 0 3.2-.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 20h16" />
    </>
  ),
  check: <path d="m4 12.5 5 5L20 6.5" />,
  alert: (
    <>
      <path d="M12 3 2.8 20h18.4Z" />
      <path d="M12 9v4.5M12 17h.01" />
    </>
  ),
  'arrow-right': (
    <>
      <path d="M4 12h16M14 6l6 6-6 6" />
    </>
  ),
  'arrow-left': (
    <>
      <path d="M20 12H4M10 6l-6 6 6 6" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V4M4 20h16" />
      <path d="M8 16v-4M12 16V8M16 16v-6M20 16v-2" />
    </>
  ),
  book: (
    <>
      <path d="M3 5.5C6 4 9 4.5 12 6v14c-3-1.5-6-2-9-.5Z" />
      <path d="M21 5.5C18 4 15 4.5 12 6v14c3-1.5 6-2 9-.5Z" />
    </>
  ),
  crown: (
    <>
      <path d="M3 7.5 7.5 12 12 4l4.5 8L21 7.5 19 20H5Z" />
      <path d="M5 20h14" />
    </>
  ),
  monitor: (
    <>
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  map: (
    <>
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z" />
      <path d="M9 3v15M15 6v15" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 7v5h-5M4 17v-5h5" />
      <path d="M6.1 8.3A7 7 0 0 1 19 7M5 17a7 7 0 0 0 12.9-1.3" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10.5V17M12 7.2h.01" />
    </>
  ),
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.5 2.9 1.1-6.1L3.2 9.5l6.1-.9Z" />,
  users: (
    <>
      <circle cx="10" cy="7.5" r="3.6" />
      <path d="M3.5 20c.5-3.5 3-5.8 6.5-5.8s6 2.3 6.5 5.8" />
      <path d="M16.4 4.3a3.6 3.6 0 0 1 0 6.9M17.8 14.5c2 .6 3.4 2.4 3.7 5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.3l3.4 2" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5.2a4 4 0 0 1-8 0Z" />
      <path d="M8 5.2H4v1.7a3.6 3.6 0 0 0 3.6 3.6M16 5.2h4v1.7a3.6 3.6 0 0 1-3.6 3.6" />
      <path d="M12 13.2V17M8 21h8M9 21c0-2.1 1.2-3.4 3-3.4s3 1.3 3 3.4" />
    </>
  ),
};

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 18, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
