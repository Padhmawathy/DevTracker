/**
 * A client's marker: one static grey person glyph, the same for every client.
 * (Clients used to pick an emoji or colour; whatever an older client stored is
 * ignored here, so nothing needs migrating.)
 */
const SIZES = { xs: 11, sm: 13, md: 16, lg: 20 } as const;

export default function JobMark({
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
