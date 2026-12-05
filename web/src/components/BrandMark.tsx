interface BrandMarkProps {
  size?: "sm" | "md" | "lg";
}

const SIZE_MAP = {
  sm: "h-8 w-8 rounded-xl",
  md: "h-9 w-9 rounded-xl",
  lg: "h-11 w-11 rounded-2xl",
};

/**
 * Custom geometric emblem for Dinachari — a calm sunrise arc nested inside
 * an open daily rhythm ring.
 */
export function BrandMark({ size = "md" }: BrandMarkProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-[var(--accent)] text-white shadow-xs ${SIZE_MAP[size]}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={size === "lg" ? "h-6 w-6" : "h-5 w-5"}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4.5 16.5h15" />
        <path d="M7.5 16.5a4.5 4.5 0 0 1 9 0" fill="currentColor" fillOpacity="0.2" />
        <path d="M12 5.2v2.2" />
        <path d="M6.8 8.3l1.5 1.5" />
        <path d="M17.2 8.3l-1.5 1.5" />
        <path d="M6.5 19.3h11" strokeOpacity="0.55" />
      </svg>
    </span>
  );
}
