"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import type { PracticeItem, SelfLearnAskResponse } from "./types";

/** "Ask Mewmew" about one grammar lesson: only when the student asks, answered from that lesson. */
export function KnowledgeAsk({ item, onLocked }: { item: PracticeItem; onLocked: () => void }) {
  const S = vi.selfLearn;
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reply, setReply] = useState<SelfLearnAskResponse | null>(null);

  async function ask() {
    if (!question.trim()) return;
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/self-learn/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: item.language, level: item.display_level, knowledge_item_id: item.id, question: question.trim() }),
      });
      if (res.status === 423) return onLocked();
      const data = await res.json();
      if (res.ok) setReply(data as SelfLearnAskResponse);
      else setError(data?.error || S.loadError);
    } catch {
      setError(S.loadError);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" size="sm" className="min-h-[44px]" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Sparkles size={15} aria-hidden="true" /> {S.tier2Button}
      </Button>
      {open && (
        <form className="space-y-2 rounded-md border border-border bg-muted/30 p-2" onSubmit={(e) => { e.preventDefault(); void ask(); }}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={S.tier2Placeholder} aria-label={S.tier2Placeholder} maxLength={1200}
              className="min-h-[44px] flex-1 rounded-md border border-[color:var(--line-field)] bg-background px-3 py-2 text-sm"
            />
            <Button type="submit" size="sm" className="min-h-[44px]" disabled={pending}>{pending ? S.tier2Sending : S.tier2Send}</Button>
          </div>
          {error && <p className="learn-msg" data-error="true" role="alert">{error}</p>}
          <div role="status">{reply && (
            <div className="space-y-1">
              <span className="learn-badge" data-tone={reply.type === "no_ai" ? "warn" : "ok"}>{reply.type === "no_ai" ? S.tier2NoAiBadge : S.tier2AiBadge}</span>
              <p className="learn-wrap text-sm whitespace-pre-line">{reply.answer}</p>
              {reply.sources?.length > 0 && <p className="learn-subtle">{S.askSources(reply.sources.map((s) => s.title_vi).join(" · "))}</p>}
            </div>
          )}</div>
        </form>
      )}
    </div>
  );
}
