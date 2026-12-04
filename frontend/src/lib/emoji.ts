/** Ready-made choices for telling clients apart. */
export const CLIENT_EMOJIS = [
  "🚀", "⭐", "🔥", "💎", "🌿", "🌸", "🍊", "🍋",
  "🐝", "🦊", "🐳", "🦉", "🎯", "🎨", "🎵", "📸",
  "💡", "📚", "🛒", "🏠", "🏥", "☕", "⚡", "🌙",
];

const PICTOGRAPH = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/**
 * The last emoji in some typed text (so a newly typed one wins), or null if
 * there is none. Keeps joined emoji such as flags and skin tones whole.
 */
export function readEmoji(text: string): string | null {
  const parts = Array.from(new Intl.Segmenter().segment(text), (s) => s.segment);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (PICTOGRAPH.test(parts[i]) && parts[i].length <= 16 && !/[\sA-Za-z0-9]/.test(parts[i])) {
      return parts[i];
    }
  }
  return null;
}

/** The first ready-made emoji no client uses yet. */
export function suggestEmoji(used: (string | null)[]): string {
  return CLIENT_EMOJIS.find((emoji) => !used.includes(emoji)) ?? CLIENT_EMOJIS[used.length % CLIENT_EMOJIS.length];
}
