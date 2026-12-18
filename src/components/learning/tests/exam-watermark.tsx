"use client"
import { useEffect, useState } from "react"
import { watermarkPositions } from "@/lib/exam/watermark"

const MOVE_MS = 20_000

/** M8-03: student code + IP + time, moved every 20 s, over the exam. Decorative for screen readers; never blocks clicks. */
export function ExamWatermark({ code, ip }: { code: string; ip: string }) {
  const [now, setNow] = useState<Date | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const step = () => { setNow(new Date()); setTick((t) => t + 1) }
    step()
    const id = window.setInterval(step, MOVE_MS)
    return () => window.clearInterval(id)
  }, [])
  if (!now) return null
  const seed = parseInt(code, 16) || 1
  const text = [code, ip, now.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })].filter(Boolean).join(" · ")
  return <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 select-none overflow-hidden print:block">
    {watermarkPositions(seed, tick, 3).map((p, i) => (
      <span key={i} className="absolute -rotate-12 whitespace-nowrap font-mono text-sm text-slate-500/25" style={{ top: `${p.top}%`, left: `${p.left}%` }}>{text}</span>
    ))}
  </div>
}
