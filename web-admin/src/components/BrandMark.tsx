interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 36, className = 'brand-mark' }: BrandMarkProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="#0B2E59">
        <path d="M50 28H98A22 22 0 0 1 120 50V64H86A10 10 0 0 0 86 84H120V98A22 22 0 0 1 98 120H50A22 22 0 0 1 28 98V50A22 22 0 0 1 50 28Z" />
        <path d="M158 28H206A22 22 0 0 1 228 50V64H194A10 10 0 0 0 194 84H228V98A22 22 0 0 1 206 120H158A22 22 0 0 1 136 98V50A22 22 0 0 1 158 28Z" />
        <path d="M50 136H109.67A20 20 0 0 0 146.33 136H206A22 22 0 0 1 227.9 156H114A8 8 0 0 0 114 172H228V206A22 22 0 0 1 206 228H50A22 22 0 0 1 28.1 208H142A8 8 0 0 0 142 192H28V158A22 22 0 0 1 50 136Z" />
        <circle cx="128" cy="128" r="12" />
      </g>
    </svg>
  );
}
