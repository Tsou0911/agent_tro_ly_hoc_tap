"use client"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { Notice, request, useAction } from "./client"

const P = vi.pages.materials

/** M6-06: records the completion (POST /api/materials/complete) and refreshes, so dependent materials unlock. */
export function MarkDone({ materialId }: { materialId: string }) {
  const op = useAction()
  return <div>
    <Button type="button" size="sm" variant="secondary" disabled={op.pending} onClick={() => void op.run(async () => {
      await request("materials/complete", { material_id: materialId })
    }, P.marked)}>{op.pending ? vi.common.processing : P.markDone}</Button>
    <Notice notice={op.notice}/>
  </div>
}
