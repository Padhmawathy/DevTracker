/**
 * A client's marker: the emoji picked for it, or a grey person glyph when it
 * has none. (Colours stored by older versions are ignored.)
 */
const SIZES = { xs: 11, sm: 13, md: 16, lg: 20 } as const;

export default function JobMark({
  emoji,
  size = "sm",
  dim = false,
  className = "",
}: {
  /** Kept so existing callers still compile; the mark is always grey. */
  color?: string | null;
  emoji?: string | null;
  size?: keyof typeof SIZES;
  dim?: boolean;
  className?: string;
}) {
  const px = SIZES[size];
  if (emoji) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center leading-none ${className}`}
        style={{ fontSize: px, width: px + 3, height: px + 3, opacity: dim ? 0.45 : 1 }}
      >
        {emoji}
      </span>
    );
  }
  return (
    <svg
      aria-hidden="true"
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--ui-secondary)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block shrink-0 ${className}`}
      style={{ opacity: dim ? 0.45 : 1 }}
    >
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}
