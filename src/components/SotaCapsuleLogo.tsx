import React from 'react';

interface SotaCapsuleLogoProps {
  size?: number;
  className?: string;
}

export const SotaCapsuleLogo: React.FC<SotaCapsuleLogoProps> = ({
  size = 36,
  className = '',
}) => {
  const uid = React.useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Логотип Sota AI 7.0 — капсула"
      role="img"
    >
      <defs>
        <linearGradient id={`${uid}-shell`} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" stopOpacity="0.45" />
          <stop offset="50%" stopColor="#6366F1" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.55" />
        </linearGradient>

        <linearGradient id={`${uid}-chamber-blue`} x1="10" y1="10" x2="36" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="48%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>

        <linearGradient id={`${uid}-chamber-violet`} x1="30" y1="8" x2="56" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="55%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#4C1D95" />
        </linearGradient>

        <linearGradient id={`${uid}-chamber-indigo`} x1="28" y1="30" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="50%" stopColor="#4338CA" />
          <stop offset="100%" stopColor="#1E1B4B" />
        </linearGradient>

        <linearGradient id={`${uid}-gloss`} x1="12" y1="10" x2="34" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        <clipPath id={`${uid}-pod-clip`}>
          <rect x="6" y="6" width="52" height="52" rx="17" />
        </clipPath>
      </defs>

      {/* Outer translucent capsule casing */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="19"
        fill="#13102B"
        stroke={`url(#${uid}-shell)`}
        strokeWidth="1.5"
      />

      {/* Three liquid detergent chambers clipped inside the capsule */}
      <g clipPath={`url(#${uid}-pod-clip)`}>
        {/* Base chamber: Deep Violet-Indigo */}
        <rect x="6" y="6" width="52" height="52" fill={`url(#${uid}-chamber-indigo)`} />

        {/* Left sweeping Royal Blue chamber */}
        <path
          d="M6 6H35C30.5 16.5 28 24.5 31.5 34.5C34.5 43 32 51 27 58H6V6Z"
          fill={`url(#${uid}-chamber-blue)`}
        />

        {/* Top-right Dark Purple chamber */}
        <path
          d="M35 6H58V31.5C49 34 40 33 32.5 29C27 26 28.5 14 35 6Z"
          fill={`url(#${uid}-chamber-violet)`}
        />

        {/* Soluble film membrane seams between chambers */}
        <path
          d="M35 6C29.5 16 28 24.5 31.5 34.5C34.5 43 32 51 27 58"
          stroke="#E0E7FF"
          strokeOpacity="0.6"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M31 28.5C39.5 33 49 33.8 58 31.5"
          stroke="#E0E7FF"
          strokeOpacity="0.55"
          strokeWidth="1.75"
          strokeLinecap="round"
        />

        {/* Top-left curved specular film sheen */}
        <path
          d="M12 22C12 14.8 16.8 11 24 11H28.5C22.5 14 17.5 18.8 14.8 25.5C13.1 25.2 12 23.8 12 22Z"
          fill={`url(#${uid}-gloss)`}
        />
        <ellipse cx="44.5" cy="15.5" rx="5.5" ry="2.4" transform="rotate(-20 44.5 15.5)" fill="#FFFFFF" fillOpacity="0.22" />
      </g>

      {/* Crisp outer capsule bevel */}
      <rect
        x="6"
        y="6"
        width="52"
        height="52"
        rx="17"
        stroke="#C7D2FE"
        strokeOpacity="0.24"
        strokeWidth="1"
      />
    </svg>
  );
};
