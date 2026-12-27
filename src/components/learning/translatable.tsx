"use client"
import { useState } from "react"
import { Languages } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"

const t = vi.translate

/** AI feedback in the language being learned; the button swaps in the Vietnamese version that came with it (no new AI call). */
export function Translatable({ text, translation, className, lang }: { text: string; translation?: string | null; className: string; lang?: string }) {
  const [translated, setTranslated] = useState(false)
  const canTranslate = Boolean(translation) && translation !== text
  return <div className="learn-list">
    <p className={className} aria-live="polite" dir="auto" lang={translated && canTranslate ? "vi" : lang}>{translated && canTranslate ? translation : text}</p>
    {canTranslate && <div><Button type="button" variant="outline" onClick={() => setTranslated(on => !on)}><Languages size={16} /> {translated ? t.original : t.toVietnamese}</Button></div>}
  </div>
}
