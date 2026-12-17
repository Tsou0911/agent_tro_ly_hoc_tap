"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { vi } from "@/lib/i18n/vi";
import { Notice, Submit, request, useAction } from "./client";

const C = vi.reflection.chat;

type Turn = { role: "user" | "assistant"; content: string };
export type ReflectionFields = { strengths?: string; weaknesses?: string; next_week_action?: string };
type ReflectionReply = ReflectionFields & { reply: string; done: boolean; no_ai?: boolean };

/** Weekly reflection chat (P1-02). The client keeps the turns; the server treats them as data only. */
export function ReflectionChat({ groupId, onDone }: { groupId: string; onDone: (fields: ReflectionFields) => void }) {
  const op = useAction();
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([{ role: "assistant", content: C.questions[0] }]);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [noAi, setNoAi] = useState(false);

  return (
    <div className="learn-list">
      <p className="learn-subtle">{C.intro}</p>
      {noAi && <p className="learn-subtle">{C.noAi}</p>}
      <div className="learn-list" aria-live="polite">
        {turns.map((turn, i) => (
          <div key={i} className="learn-item">
            <span className="learn-badge">{turn.role === "user" ? C.you : C.coach}</span>
            <p className={turn.role === "user" ? "learn-wrap" : "learn-feedback"}>{turn.content}</p>
          </div>
        ))}
      </div>
      {done ? (
        <p className="learn-msg" role="status">{C.saved}</p>
      ) : (
        <form
          className="learn-form"
          onSubmit={(e) => {
            e.preventDefault();
            const text = message.trim();
            if (!text) return;
            void op.run(async () => {
              const res = await request<ReflectionReply>("reflection", { group_id: groupId, history: turns, message: text });
              setTurns((list) => [...list, { role: "user", content: text }, { role: "assistant", content: res.reply }]);
              setMessage("");
              setNoAi(Boolean(res.no_ai));
              if (res.done) {
                setDone(true);
                onDone(res);
                router.refresh();
              }
            }, "", false);
          }}
        >
          <label>
            {C.answer}
            <textarea name="message" rows={3} required maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
          <Submit pending={op.pending}>{C.send}</Submit>
        </form>
      )}
      <Notice notice={op.notice} />
    </div>
  );
}
