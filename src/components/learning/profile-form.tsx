"use client";

import { vi } from "@/lib/i18n/vi";
import { Notice, request, Submit, useAction, val } from "./client";

export function ProfileForm({ fullName, nickname, email }: { fullName: string; nickname: string; email: string }) {
  const save = useAction();
  return (
    <section className="learn-box">
      <form
        className="learn-form"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void save.run(async () => {
            await request("profile", { full_name: val(data, "full_name"), nickname: val(data, "nickname") }, "PUT");
          }, vi.profile.saved);
        }}
      >
        <label>
          {vi.auth.displayName}
          <input name="full_name" defaultValue={fullName} autoComplete="name" maxLength={100} required pattern=".*\p{L}.*" />
        </label>
        <label>
          {vi.profile.nickname}
          <input name="nickname" defaultValue={nickname} autoComplete="nickname" maxLength={50} aria-describedby="nickname-hint" />
        </label>
        <p id="nickname-hint" className="learn-subtle">{vi.profile.nicknameHint}</p>
        <p className="learn-subtle">{vi.auth.email}: {email}</p>
        <Submit pending={save.pending}>{vi.profile.save}</Submit>
        <Notice notice={save.notice} />
      </form>
    </section>
  );
}
