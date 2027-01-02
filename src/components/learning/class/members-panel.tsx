"use client";

import { useState } from "react";
import { Check, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, useAction } from "../client";
import { dateLabel, Empty } from "../common";
import { Invite } from "../groups";
import { ClassSettings } from "./settings-panel";
import type { GroupMemberItem, GroupSettingsItem } from "./types";

const t = vi.classTabs;

export function MembersPanel({ groupId, joinCode, members, settings, nowIso }: {
  groupId: string; joinCode: string; members: GroupMemberItem[]; settings: GroupSettingsItem; nowIso: string;
}) {
  const op = useAction();
  const [busyId, setBusyId] = useState<string | null>(null);
  const pending = members.filter((member) => member.status === "pending");
  const active = members.filter((member) => member.status === "active");

  function setStatus(studentId: string, status: "active" | "removed", success: string) {
    setBusyId(studentId);
    void op.run(async () => {
      try {
        await request("groups/members", { group_id: groupId, student_id: studentId, status }, "PATCH");
      } finally {
        setBusyId(null);
      }
    }, success);
  }
  const label = (id: string, text: string) => (op.pending && busyId === id ? vi.common.processing : text);

  return (
    <div className="learn-two">
      <div className="learn-list">
        <Notice notice={op.notice} />
        {pending.length > 0 && (
          <section className="learn-box">
            <h2>{t.pendingHeading(pending.length)}</h2>
            {pending.map((member) => (
              <div className="learn-item" key={member.id}>
                <div className="learn-row">
                  <div>
                    <strong>{member.name}</strong>
                    <p className="learn-subtle">{t.requested(dateLabel(member.joined_at))}</p>
                    {member.nickname && <p className="learn-subtle">{t.nickname(member.nickname)}</p>}
                  </div>
                  <div className="learn-actions">
                    <Button type="button" size="sm" disabled={op.pending}
                      onClick={() => setStatus(member.id, "active", t.memberApproved)}>
                      <Check size={15} />
                      {label(member.id, t.approve)}
                    </Button>
                    <Button type="button" variant="outline" size="sm" disabled={op.pending}
                      onClick={() => setStatus(member.id, "removed", t.memberRejected)}>
                      <X size={15} />
                      {t.reject}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </section>
        )}
        <section className="learn-box">
          <div className="learn-row">
            <h2>
              {vi.teacherGroups.studentsHeading} ({active.length})
            </h2>
          </div>
          {!active.length ? (
            <Empty title={vi.teacherGroups.noStudents}>{t.membersEmpty}</Empty>
          ) : (
            active.map((member) => (
              <div className="learn-item" key={member.id}>
                <div className="learn-row">
                  <div>
                    <strong>{member.name}</strong>
                    <p className="learn-subtle">{t.joined(dateLabel(member.joined_at))}</p>
                    {member.nickname && <p className="learn-subtle">{t.nickname(member.nickname)}</p>}
                  </div>
                  <Button type="button" variant="outline" size="sm" disabled={op.pending} aria-label={`${t.removeMember}: ${member.name}`}
                    onClick={() => { if (window.confirm(t.removeConfirm(member.name))) setStatus(member.id, "removed", t.memberRemoved) }}>
                    <Trash2 size={15} />
                    {label(member.id, t.removeMember)}
                  </Button>
                </div>
              </div>
            ))
          )}
        </section>
      </div>
      <div className="learn-list">
        <Invite code={joinCode} />
        <ClassSettings groupId={groupId} settings={settings} nowIso={nowIso} />
      </div>
    </div>
  );
}
