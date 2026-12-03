import { CLIENT_EMOJIS, readEmoji } from "../lib/emoji";

/** A grid of ready-made client emoji, plus a box for typing any other one. */
export default function EmojiPicker({
  value,
  onPick,
  label,
}: {
  value: string | null;
  onPick: (emoji: string) => void;
  label: string;
}) {
  const custom = value && !CLIENT_EMOJIS.includes(value) ? value : "";

  return (
    <div role="group" aria-label={label} className="w-full">
      <div className="grid grid-cols-8 gap-1">
        {CLIENT_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-pressed={value === emoji}
            onClick={() => onPick(emoji)}
            className={`flex aspect-square items-center justify-center rounded-[8px] text-[17px] leading-none ${
              value === emoji ? "bg-[var(--ui-fill-strong)]" : "hover:bg-[var(--ui-fill)]"
            }`}
          >
            {emoji}
          </button>
        ))}
      </div>
      <input
        value={custom}
        onChange={(e) => {
          const emoji = readEmoji(e.target.value);
          if (emoji) onPick(emoji);
        }}
        // Select what is there, so the next emoji typed replaces it.
        onFocus={(e) => e.currentTarget.select()}
        // Enter here must not submit a surrounding form.
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        aria-label="Type another emoji"
        placeholder="Or type any other emoji"
        className="mt-2 w-full rounded-[8px] bg-[var(--ui-fill)] px-2.5 py-1.5 text-[13px] outline-none"
      />
    </div>
  );
}
