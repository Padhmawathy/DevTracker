import { formatDuration } from "../lib/duration";

/** Apps and the time spent in each, as quiet rows. */
export default function AppList({ apps, className = "" }: { apps: [string, number][]; className?: string }) {
  return (
    <ul className={`divide-y divide-[var(--ui-hairline)] ${className}`}>
      {apps.map(([name, seconds]) => (
        <li key={name} className="flex items-baseline justify-between gap-4 py-2.5">
          <span className="truncate text-[14px]" title={name}>{name}</span>
          <span className="shrink-0 text-[13px] tabular-nums text-[var(--ui-secondary)]">{formatDuration(seconds)}</span>
        </li>
      ))}
    </ul>
  );
}
