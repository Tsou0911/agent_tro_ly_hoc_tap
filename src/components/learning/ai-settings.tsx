"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import type { LlmPreset } from "@/lib/llm/presets"
import type { LlmKeyStatus } from "@/types/database"
import { Notice, Submit, request, useAction, val } from "./client"
import { dateLabel } from "./common"

const t = vi.aiSettings

export type AiSettingsData = {
  preset: string; base_url: string; model_smart: string; model_fast: string; model_vision: string | null
  daily_cap_per_group: number; key_last4: string; status: LlmKeyStatus; verified_at: string | null
} | null

type TestResult = { ok: boolean; error: string | null }

export function AiSettingsForm({ settings, presets }: { settings: AiSettingsData; presets: readonly LlmPreset[] }) {
  const op = useAction()
  const router = useRouter()
  const [presetId, setPresetId] = useState(settings?.preset ?? presets[0]?.id ?? "custom")
  const preset = presets.find(p => p.id === presetId)
  const isFree = preset?.pricing.includes("free_tier")

  async function test() {
    const result = await request<TestResult>("teacher/llm-settings/test", {})
    router.refresh() // the status changes even when the test fails
    if (!result.ok) throw new Error(result.error ?? vi.common.requestFailed)
  }

  return <div className="learn-list">
    <p>{t.status}: <strong>{t.statuses[settings?.status ?? "none"]}</strong>
      {settings?.verified_at && <> · {t.verifiedAt}: {dateLabel(settings.verified_at, true)}</>}</p>
    <form className="learn-form" onSubmit={e => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      const apiKey = val(data, "api_key")
      void op.run(async () => {
        await request("teacher/llm-settings", {
          preset: presetId,
          ...(preset?.baseUrl ? {} : { base_url: val(data, "base_url") }),
          ...(apiKey ? { api_key: apiKey } : {}),
          model_smart: val(data, "model_smart"),
          model_fast: val(data, "model_fast"),
          model_vision: val(data, "model_vision") || null,
          daily_cap_per_group: Number(val(data, "daily_cap_per_group")),
        }, "PUT")
        await test()
      }, t.testOk)
    }}>
      <label>{t.provider}
        <select name="preset" value={presetId} onChange={e => setPresetId(e.target.value)}>
          {presets.map(p => <option key={p.id} value={p.id}>{p.baseUrl ? p.label : vi.aiSettings.customPreset}</option>)}
        </select>
      </label>
      {preset?.baseUrl
        ? <p className="learn-subtle">{preset.baseUrl}</p>
        : <label>{t.baseUrl}<input required name="base_url" type="url" inputMode="url" maxLength={300}
            defaultValue={settings?.preset === "custom" ? settings.base_url : ""} placeholder="https://"/></label>}
      <label>{t.apiKey}
        <input name="api_key" type="password" autoComplete="off" spellCheck={false} maxLength={1024}
          required={!settings} minLength={8} placeholder={settings ? t.apiKeyKeep(settings.key_last4) : t.apiKeyPlaceholder}/>
      </label>
      <label>{t.modelSmart}<input required name="model_smart" maxLength={200} defaultValue={settings?.model_smart}/></label>
      <label>{t.modelFast}<input required name="model_fast" maxLength={200} defaultValue={settings?.model_fast}/></label>
      <label>{t.modelVision}<input name="model_vision" maxLength={200} defaultValue={settings?.model_vision ?? ""}/></label>
      <label>{t.dailyCap}<input required name="daily_cap_per_group" type="number" min={1} max={5000} step={1}
        defaultValue={settings?.daily_cap_per_group ?? 100}/></label>
      <p className="learn-msg" data-tone="warn" role="note">{isFree ? t.warningFree : t.warningPaid}</p>
      <Submit pending={op.pending}>{t.save}</Submit>
    </form>
    {settings && <div className="learn-actions flex-wrap">
      <Button type="button" variant="outline" disabled={op.pending} onClick={() => void op.run(test, t.testOk)}>{t.test}</Button>
      <Button type="button" variant="outline" disabled={op.pending} onClick={() => {
        if (window.confirm(t.removeConfirm)) void op.run(() => request("teacher/llm-settings", {}, "DELETE"), t.removed)
      }}>{t.remove}</Button>
    </div>}
    <Notice notice={op.notice}/>
  </div>
}
