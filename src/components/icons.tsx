// Minimal 15px stroke icons for the toolbar — inline SVG, currentColor, no
// dependency. Decorative only: buttons keep their text labels for a11y.
interface IconProps {
  size?: number;
}

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const
});

export function LibraryIcon({ size = 15 }: IconProps) {
  return (
    <svg {...base(size)}>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
    </svg>
  );
}

export function AtmosphereIcon({ size = 15 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M7 18a4.5 4.5 0 1 1 .7-8.95A6 6 0 0 1 19.5 11 3.75 3.75 0 0 1 18 18Z" />
    </svg>
  );
}

export function MaterialsIcon({ size = 15 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="m12 3 9 5-9 5-9-5Z" />
      <path d="m3 13 9 5 9-5" />
      <path d="m3 17.5 9 5 9-5" opacity="0.55" />
    </svg>
  );
}

export function ExportIcon({ size = 15 }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4 19.5h16" />
    </svg>
  );
}
