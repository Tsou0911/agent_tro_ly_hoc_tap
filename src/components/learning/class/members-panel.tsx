"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, useAction } from "../client";
import { dateLabel, Empty } from "../common";
import { Invite } from "../groups";
import type { GroupMemberItem } from "./types";

const t = vi.classTabs;

export function MembersPanel({ groupId, joinCode, members }: { groupId: string; joinCode: string; members: GroupMemberItem[] }) {
  const op = useAction();
  const [removingId, setRemovingId] = useState<string | null>(null);

  return (
    <div className="learn-two">
      <section className="learn-box">
        <div className="learn-row">
          <h2>
            {vi.teacherGroups.studentsHeading} ({members.length})
          </h2>
        </div>
        <Notice notice={op.notice} />
        {!members.length ? (
          <Empty title={vi.teacherGroups.noStudents}>{t.membersEmpty}</Empty>
        ) : (
          members.map((member) => (
            <div className="learn-item" key={member.id}>
              <div className="learn-row">
                <div>
                  <strong>{member.name}</strong>
                  <p className="learn-subtle">{t.joined(dateLabel(member.joined_at))}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={op.pending}
                  onClick={() => {
                    setRemovingId(member.id);
                    void op.run(async () => {
                      try {
                        await request("groups", { group_id: groupId, student_id: member.id }, "DELETE");
                      } finally {
                        setRemovingId(null);
                      }
                    }, t.memberRemoved);
                  }}
                >
                  <Trash2 size={15} />
                  {op.pending && removingId === member.id ? vi.common.processing : t.removeMember}
                </Button>
              </div>
            </div>
          ))
        )}
      </section>
      <Invite code={joinCode} />
    </div>
  );
}
