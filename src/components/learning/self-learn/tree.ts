import type { Track } from "@/lib/exercise/practice";
import { byLevel } from "@/lib/exercise/taxonomy";
import type { PracticeItem } from "./types";

/** S2-15: the branches of a part come from the rows, never from a list per language. Grammar: level → topic. Vocabulary: group → deck. */
const groupOf = (track: Track, item: PracticeItem) => (track === "grammar" ? item.display_level : item.collection);

export const groupsOf = (track: Track, items: PracticeItem[]) => [...new Set(items.map((item) => groupOf(track, item)))].sort(track === "grammar" ? byLevel : undefined);

export function decksOf(track: Track, items: PracticeItem[], group: string) {
  const decks = new Map<string, { level: string; topic: string; items: PracticeItem[] }>();
  for (const item of items) {
    if (groupOf(track, item) !== group) continue;
    const key = `${item.display_level}\n${item.topic}`;
    const deck = decks.get(key) ?? { level: item.display_level, topic: item.topic, items: [] };
    deck.items.push(item);
    decks.set(key, deck);
  }
  return [...decks.values()].sort((a, b) => byLevel(a.level, b.level));
}

/** Without tone or accent marks, so typing without them still finds the note. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[\u0110\u0111]/g, "d").toLowerCase();
export const matches = (item: PracticeItem, query: string) =>
  plain([item.title_vi, item.title_target, item.topic, item.summary_vi, item.search_keywords].join(" ")).includes(plain(query.trim()));
