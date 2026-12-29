import { vi } from "@/lib/i18n/vi";
import type { PracticeItem } from "./types";

const TONE = { new: undefined, weak: "bad", learning: "warn", strong: "ok" } as const;

/** How well a lesson or word is remembered, and whether it is time to review it. */
export function MemoryBadge({ item }: { item: PracticeItem }) {
  const S = vi.selfLearn;
  return (
    <>
      <span className="learn-badge" data-tone={TONE[item.stage]}>{S.stages[item.stage]}</span>
      {item.due && <span className="learn-badge" data-tone="warn">{S.due}</span>}
    </>
  );
}

export function Examples({ item }: { item: PracticeItem }) {
  if (item.examples.length === 0) return null;
  return (
    <ul className="space-y-1 rounded-md bg-muted/40 p-2 text-sm">
      {item.examples.map((ex, i) => (
        <li key={i}>
          <strong lang={item.language}>{ex.target}</strong>
          {(ex.pinyin || ex.reading) && <span className="learn-subtle"> ({ex.pinyin || ex.reading})</span>} — {ex.vi}
        </li>
      ))}
    </ul>
  );
}
