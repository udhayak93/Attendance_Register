import React from 'react';

export function BrandMark({ size = 'md', variant = 'dark' }) {
  const sizes = {
    sm: 'h-8 w-8',
    md: 'h-10 w-10',
    lg: 'h-12 w-12',
  };

  const isLightOnDark = variant === 'light';

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={`${sizes[size] || sizes.md} shrink-0`}
      aria-hidden="true"
    >
      <rect
        width="64"
        height="64"
        rx="14"
        fill={isLightOnDark ? 'rgba(255,255,255,0.12)' : '#013220'}
      />
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="11.5"
        stroke={isLightOnDark ? 'rgba(167,243,208,0.35)' : '#34D399'}
        strokeOpacity={isLightOnDark ? '1' : '0.4'}
        strokeWidth="2"
      />
      <path
        d="M17 19L30 47H34L47 19H40.5L32 38.2L23.5 19H17Z"
        fill="#FFFFFF"
      />
      <rect x="26" y="14.5" width="12" height="3.5" rx="1.75" fill="#34D399" />
    </svg>
  );
}

export function BrandLogo({
  size = 'md',
  variant = 'dark',
  subtitle = 'Attendance Register',
  companyName = 'VAIKUNTHAN PVT LTD',
}) {
  const isLight = variant === 'light';
  return (
    <div className="inline-flex items-center gap-3 min-w-0">
      <BrandMark size={size} variant={variant} />
      <div className="min-w-0">
        <div
          className={`truncate font-bold tracking-wide ${
            size === 'lg' ? 'text-base' : 'text-sm'
          } ${isLight ? 'text-white' : 'text-[#013220]'}`}
        >
          {companyName}
        </div>
        {subtitle && (
          <div
            className={`truncate text-[11px] font-medium ${
              isLight ? 'text-emerald-200/85' : 'text-slate-500'
            }`}
          >
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}
