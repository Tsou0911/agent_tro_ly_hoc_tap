"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { Notice, request, useAction } from "./client"

const C = vi.consent

/** M8-01: shows what is recorded and asks before a proctored exam; accepting refreshes the page into the exam. */
export function ConsentGate({ kind }: { kind: "exam_telemetry" }) {
  const op = useAction()
  const [declined, setDeclined] = useState(false)
  const answer = (granted: boolean) => void op.run(async () => {
    await request("consents", { kind, granted })
    setDeclined(!granted)
  }, "", granted)
  return <section className="learn-box" aria-labelledby="consent-title">
    <h2 id="consent-title">{C[kind].title}</h2>
    {C[kind].body.map((line) => <p key={line}>{line}</p>)}
    <div className="learn-actions">
      <Button type="button" disabled={op.pending} onClick={() => answer(true)}>{C.accept}</Button>
      <Button type="button" variant="outline" disabled={op.pending} onClick={() => answer(false)}>{C.decline}</Button>
    </div>
    {declined && <p className="learn-feedback" role="status">{C.declined}</p>}
    <Notice notice={op.notice} />
  </section>
}
