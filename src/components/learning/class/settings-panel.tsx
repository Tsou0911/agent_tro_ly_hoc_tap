"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, Submit, useAction, val } from "../client";
import type { GroupSettingsItem } from "./types";

const t = vi.classTabs;
// The expiry input is in Vietnam time (UTC+7, no DST), so the server render and the browser show the same value.
const toVnInput = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16);
const fromVnInput = (value: string) => new Date(`${value}:00+07:00`).toISOString();

/** M6-02: join mode, invite expiry, lock and a new join code (the old link and QR stop working). */
export function ClassSettings({ groupId, settings, nowIso }: { groupId: string; settings: GroupSettingsItem; nowIso: string }) {
  const save = useAction();
  const regenerate = useAction();
  const expired = settings.invite_expires_at !== null && Date.parse(settings.invite_expires_at) <= Date.parse(nowIso);

  return (
    <section className="learn-box">
      <div className="learn-row">
        <h2>{t.settingsHeading}</h2>
        <div className="learn-actions">
          {settings.locked && <span className="learn-badge">{t.lockedBadge}</span>}
          {expired && <span className="learn-badge">{t.expiredBadge}</span>}
        </div>
      </div>
      <form
        className="learn-form"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const expires = val(data, "invite_expires_at");
          void save.run(
            () =>
              request("groups", {
                group_id: groupId,
                join_mode: val(data, "join_mode"),
                invite_expires_at: expires ? fromVnInput(expires) : null,
                locked: data.has("locked"),
              }, "PATCH"),
            t.settingsSaved,
          );
        }}
      >
        <label>
          {t.joinMode}
          <select name="join_mode" defaultValue={settings.join_mode}>
            <option value="auto">{t.joinModeAuto}</option>
            <option value="approval">{t.joinModeApproval}</option>
          </select>
        </label>
        <label>
          {t.inviteExpiresAt}
          <input
            type="datetime-local" max="9999-12-31T23:59"
            name="invite_expires_at"
            defaultValue={settings.invite_expires_at ? toVnInput(settings.invite_expires_at) : ""}
            aria-describedby="invite-expiry-hint"
          />
        </label>
        <p id="invite-expiry-hint" className="learn-subtle">{t.inviteExpiresHint}</p>
        <label className="learn-choice">
          <input type="checkbox" name="locked" defaultChecked={settings.locked} /> {t.lockClass}
        </label>
        <Submit pending={save.pending}>{t.saveSettings}</Submit>
        <Notice notice={save.notice} />
      </form>
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={regenerate.pending}
          onClick={() => {
            if (!window.confirm(t.regenerateConfirm)) return;
            void regenerate.run(() => request("groups", { group_id: groupId, regenerate_code: true }, "PATCH"), t.codeRegenerated);
          }}
        >
          <RefreshCw size={15} /> {regenerate.pending ? vi.common.processing : t.regenerateCode}
        </Button>
      </div>
      <Notice notice={regenerate.notice} />
    </section>
  );
}
