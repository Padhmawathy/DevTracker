/** Small line icons for the Tasks page (shared by the laptop, Mac and phone apps). */
import type { TaskPriority } from "../services/api";

type Props = { size?: number; className?: string; color?: string };

function Line({ d, size = 14, className, color, label }: Props & { d: string; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? "currentColor"}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={d} />
    </svg>
  );
}

export const BellIcon = (p: Props & { label?: string }) => (
  <Line {...p} d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0" />
);

export const RepeatIcon = (p: Props & { label?: string }) => (
  <Line {...p} d="m17 3 3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4" />
);

const PRIORITY: Record<Exclude<TaskPriority, "none">, { color: string; label: string }> = {
  low: { color: "#0a84ff", label: "Low priority" },
  medium: { color: "#ff9f0a", label: "Medium priority" },
  high: { color: "#ff453a", label: "High priority" },
};

/** A flag in the priority's colour (nothing for "none"). */
export function PriorityFlag({ priority, size = 13 }: { priority: TaskPriority; size?: number }) {
  if (priority === "none") return null;
  const { color, label } = PRIORITY[priority];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={label} className="inline-block shrink-0 align-[-1px]">
      <path d="M5 21V4" stroke={color} strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M5 4.5h11.5L14 9l2.5 4.5H5Z" fill={color} stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/** A coloured circle with a white glyph, for the smart lists. */
export function ListBadge({ d, color, size = 22 }: { d: string; color: string; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, background: color }}>
      <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={d} />
      </svg>
    </span>
  );
}
