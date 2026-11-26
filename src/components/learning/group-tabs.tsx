"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { daysLeft } from "@/lib/progress/aims";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, useAction } from "./client";
import { dateLabel, Empty } from "./common";
import { AimForm, Invite, MaterialUpload } from "./groups";
import { Publish, TestBuilder } from "./tests";
import { ReplyForm } from "./tutor";

export const GROUP_TAB_KEYS = [
  "members",
  "aims",
  "materials",
  "tests",
  "questions",
  "progress",
] as const;

export type GroupTabKey = (typeof GROUP_TAB_KEYS)[number];

export interface GroupMemberItem {
  id: string;
  name: string;
  joined_at: string;
}

export interface GroupAimItem {
  id: string;
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  target_tests: number;
  target_min_score: number;
  target_listening: number;
  target_writing: number;
  target_speaking_mins: number;
}

export interface GroupMaterialItem {
  id: string;
  title: string;
  file_type: string;
  created_at: string;
  signedUrl: string | null;
  chunkCount: number;
}

export interface GroupTestItem {
  id: string;
  title: string;
  description: string;
  due_date: string | null;
  time_limit_mins: number | null;
  is_published: boolean;
  questionCount: number;
  submissionCount: number;
}

export interface GroupEscalationItem {
  id: string;
  studentName: string;
  question: string;
  ai_context: string;
  teacher_reply: string | null;
  status: "open" | "answered";
  created_at: string;
  answered_at: string | null;
}

interface GroupTabsProps {
  groupId: string;
  joinCode: string;
  initialTab: GroupTabKey;
  nowIso: string;
  members: GroupMemberItem[];
  aims: GroupAimItem[];
  materials: GroupMaterialItem[];
  tests: GroupTestItem[];
  escalations: GroupEscalationItem[];
  openEscalationCount: number;
  progressPanel: ReactNode;
}

const TAB_LABELS: Record<GroupTabKey, string> = {
  members: "Thành viên",
  aims: "Mục tiêu",
  materials: "Tài liệu",
  tests: "Bài kiểm tra",
  questions: "Câu hỏi",
  progress: "Tiến độ",
};

export function GroupTabs({
  groupId,
  joinCode,
  initialTab,
  nowIso,
  members,
  aims,
  materials,
  tests,
  escalations,
  openEscalationCount,
  progressPanel,
}: GroupTabsProps) {
  const [activeTab, setActiveTab] = useState<GroupTabKey>(initialTab);
  const tabRefs = useRef<Partial<Record<GroupTabKey, HTMLButtonElement | null>>>({});
  const memberOp = useAction();
  const materialOp = useAction();
  const [removingStudentId, setRemovingStudentId] = useState<string | null>(null);
  const [removingMaterialId, setRemovingMaterialId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  function selectTab(next: GroupTabKey) {
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let targetIndex: number | null = null;
    if (event.key === "ArrowRight") targetIndex = (currentIndex + 1) % GROUP_TAB_KEYS.length;
    else if (event.key === "ArrowLeft") targetIndex = (currentIndex - 1 + GROUP_TAB_KEYS.length) % GROUP_TAB_KEYS.length;
    else if (event.key === "Home") targetIndex = 0;
    else if (event.key === "End") targetIndex = GROUP_TAB_KEYS.length - 1;

    if (targetIndex === null) return;
    event.preventDefault();
    const nextKey = GROUP_TAB_KEYS[targetIndex];
    selectTab(nextKey);
    tabRefs.current[nextKey]?.focus();
  }

  return (
    <div className="learn-list">
      <div role="tablist" aria-label="Quản lý lớp học" className="class-tabs">
        {GROUP_TAB_KEYS.map((key, index) => {
          const isSelected = activeTab === key;
          return (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[key] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${key}`}
              aria-selected={isSelected}
              aria-controls={`panel-${key}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => selectTab(key)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                isSelected
                  ? "border-[#164f42] bg-[#164f42] text-white"
                  : "border-[#d4dfd6] bg-white text-[#183e38] hover:bg-[#f2f6f1]"
              }`}
            >
              <span>{TAB_LABELS[key]}</span>
              {key === "questions" && (
                <span
                  aria-label={`${openEscalationCount} câu hỏi chờ trả lời`}
                  className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold ${
                    openEscalationCount > 0
                      ? isSelected
                        ? "bg-amber-200 text-amber-950"
                        : "bg-amber-100 text-amber-900"
                      : isSelected
                        ? "bg-white/20 text-white"
                        : "bg-[#eef5ee] text-[#205d4e]"
                  }`}
                >
                  {openEscalationCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Thành viên */}
      <div role="tabpanel" id="panel-members" aria-labelledby="tab-members" hidden={activeTab !== "members"}>
        <div className="learn-two">
          <section className="learn-box">
            <div className="learn-row">
              <h2>
                {vi.teacherGroups.studentsHeading} ({members.length})
              </h2>
            </div>
            <Notice notice={memberOp.notice} />
            {!members.length ? (
              <Empty title={vi.teacherGroups.noStudents}>
                Sinh viên tham gia bằng mã mời hoặc liên kết sẽ xuất hiện ở đây.
              </Empty>
            ) : (
              members.map((member) => {
                const isRemoving = memberOp.pending && removingStudentId === member.id;
                return (
                  <div className="learn-item" key={member.id}>
                    <div className="learn-row">
                      <div>
                        <strong>{member.name}</strong>
                        <p className="learn-subtle">Tham gia {dateLabel(member.joined_at)}</p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={memberOp.pending}
                        onClick={() => {
                          setRemovingStudentId(member.id);
                          void memberOp.run(async () => {
                            try {
                              await request(
                                "groups",
                                { group_id: groupId, student_id: member.id },
                                "DELETE",
                              );
                            } finally {
                              setRemovingStudentId(null);
                            }
                          }, "Đã xóa sinh viên khỏi lớp.");
                        }}
                      >
                        <Trash2 size={15} />
                        {isRemoving ? vi.common.processing : "Xóa khỏi lớp"}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
          <Invite code={joinCode} />
        </div>
      </div>

      {/* Mục tiêu */}
      <div role="tabpanel" id="panel-aims" aria-labelledby="tab-aims" hidden={activeTab !== "aims"}>
        <div className="learn-two">
          <section className="learn-box">
            <h2>Mục tiêu của lớp ({aims.length})</h2>
            {!aims.length ? (
              <Empty title="Chưa có mục tiêu">
                Thiết lập mục tiêu theo khoảng thời gian để theo dõi tiến độ học tập.
              </Empty>
            ) : (
              aims.map((aim) => {
                const remaining = daysLeft(aim, nowIso);
                return (
                  <article className="learn-item" key={aim.id}>
                    <div className="learn-row">
                      <h3>{aim.title}</h3>
                      <span className="learn-badge">Còn {remaining} ngày</span>
                    </div>
                    <p className="learn-subtle">
                      {dateLabel(aim.start_date)} – {dateLabel(aim.end_date)}
                    </p>
                    {aim.description && <p className="learn-wrap">{aim.description}</p>}
                    <dl className="learn-stats">
                      <div>
                        <dt>Bài kiểm tra</dt>
                        <dd>
                          {aim.target_tests} bài (≥ {aim.target_min_score}/100)
                        </dd>
                      </div>
                      <div>
                        <dt>Bài nghe</dt>
                        <dd>{aim.target_listening} bài</dd>
                      </div>
                      <div>
                        <dt>Bài viết</dt>
                        <dd>{aim.target_writing} bài</dd>
                      </div>
                      <div>
                        <dt>Phút nói</dt>
                        <dd>{aim.target_speaking_mins} phút</dd>
                      </div>
                    </dl>
                  </article>
                );
              })
            )}
          </section>
          <section className="learn-box">
            <h2>{vi.teacherGroups.addGoal}</h2>
            <AimForm groupId={groupId} />
          </section>
        </div>
      </div>

      {/* Tài liệu */}
      <div role="tabpanel" id="panel-materials" aria-labelledby="tab-materials" hidden={activeTab !== "materials"}>
        <div className="learn-two">
          <section className="learn-box">
            <h2>
              {vi.teacherGroups.materials} ({materials.length})
            </h2>
            <Notice notice={materialOp.notice} />
            {!materials.length ? (
              <Empty title={vi.teacherGroups.noMaterials}>
                Tải tệp PDF hoặc DOCX để gia sư AI tra cứu và trích dẫn nguồn cho sinh viên.
              </Empty>
            ) : (
              materials.map((material) => {
                const isRemoving = materialOp.pending && removingMaterialId === material.id;
                return (
                  <article className="learn-item" key={material.id}>
                    <div className="learn-row">
                      <div>
                        {material.signedUrl ? (
                          <a className="learn-link" href={material.signedUrl} target="_blank" rel="noreferrer">
                            {material.title}
                          </a>
                        ) : (
                          <strong>{material.title}</strong>
                        )}
                        <p className="learn-subtle">
                          {material.file_type.toUpperCase()} · {material.chunkCount} đoạn trích ·{" "}
                          {dateLabel(material.created_at)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={materialOp.pending}
                        onClick={() => {
                          setRemovingMaterialId(material.id);
                          void materialOp.run(async () => {
                            try {
                              await request(
                                "materials/upload",
                                { group_id: groupId, material_id: material.id },
                                "DELETE",
                              );
                            } finally {
                              setRemovingMaterialId(null);
                            }
                          }, "Đã xóa tài liệu.");
                        }}
                      >
                        <Trash2 size={15} />
                        {isRemoving ? vi.common.processing : "Xóa"}
                      </Button>
                    </div>
                  </article>
                );
              })
            )}
          </section>
          <section className="learn-box">
            <h2>{vi.groups.uploadMaterials}</h2>
            <MaterialUpload groupId={groupId} />
          </section>
        </div>
      </div>

      {/* Bài kiểm tra */}
      <div role="tabpanel" id="panel-tests" aria-labelledby="tab-tests" hidden={activeTab !== "tests"}>
        <div className="learn-list">
          <details className="learn-box learn-details">
            <summary>Tạo bài kiểm tra mới</summary>
            <TestBuilder groupId={groupId} />
          </details>

          <section className="learn-box">
            <div className="learn-row">
              <h2>
                {vi.teacherGroups.tests} ({tests.length})
              </h2>
              <Link className="learn-link" href={`/teacher/tests?group=${groupId}`}>
                Mở trang chấm bài & chi tiết
              </Link>
            </div>

            {!tests.length ? (
              <Empty title="Chưa có bài kiểm tra">
                Tạo bài kiểm tra mới ở biểu mẫu phía trên để giao cho sinh viên.
              </Empty>
            ) : (
              tests.map((test) => (
                <article className="learn-item" key={test.id}>
                  <div className="learn-row">
                    <h3>{test.title}</h3>
                    <span
                      className={`learn-badge border ${
                        test.is_published
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-amber-200 bg-amber-50 text-amber-900"
                      }`}
                    >
                      {test.is_published ? "Đã công bố" : "Bản nháp"}
                    </span>
                  </div>
                  {test.description && <p className="learn-wrap">{test.description}</p>}
                  <p className="learn-subtle">
                    {test.questionCount} câu hỏi · {test.submissionCount} bài nộp ·{" "}
                    {test.due_date ? `Hạn ${dateLabel(test.due_date, true)}` : "Không có hạn nộp"}
                    {test.time_limit_mins ? ` · ${test.time_limit_mins} phút` : ""}
                  </p>
                  <div className="learn-actions">
                    {!test.is_published && <Publish id={test.id} />}
                    <Link className="learn-link" href={`/teacher/tests?group=${groupId}`}>
                      Chấm bài & xem chi tiết
                    </Link>
                  </div>
                </article>
              ))
            )}
          </section>
        </div>
      </div>

      {/* Câu hỏi */}
      <div role="tabpanel" id="panel-questions" aria-labelledby="tab-questions" hidden={activeTab !== "questions"}>
        <section className="learn-box">
          <div className="learn-row">
            <h2>Câu hỏi chuyển tiếp ({escalations.length})</h2>
            <span className="learn-badge">{openEscalationCount} chờ trả lời</span>
          </div>

          {!escalations.length ? (
            <Empty title="Chưa có câu hỏi nào">
              Các câu hỏi sinh viên chuyển tới giáo viên từ gia sư AI sẽ hiển thị tại đây.
            </Empty>
          ) : (
            escalations.map((item) => (
              <article className="learn-question" key={item.id}>
                <div className="learn-row">
                  <div>
                    <strong>{item.studentName}</strong>
                    <p className="learn-subtle">{dateLabel(item.created_at, true)}</p>
                  </div>
                  <span
                    className={`learn-badge border ${
                      item.status === "open"
                        ? "border-amber-200 bg-amber-50 text-amber-900"
                        : "border-emerald-200 bg-emerald-50 text-emerald-800"
                    }`}
                  >
                    {item.status === "open" ? "Chờ trả lời" : "Đã trả lời"}
                  </span>
                </div>

                <h3>{item.question}</h3>

                {item.ai_context && (
                  <div className="learn-quote">
                    <p className="learn-subtle font-semibold">Ngữ cảnh từ gia sư AI</p>
                    <p className="learn-wrap">{item.ai_context}</p>
                  </div>
                )}

                {item.status === "open" ? (
                  <ReplyForm id={item.id} />
                ) : (
                  <div className="learn-feedback">
                    <strong>
                      Phản hồi của giáo viên
                      {item.answered_at ? ` · ${dateLabel(item.answered_at, true)}` : ""}
                    </strong>
                    <p className="learn-wrap">{item.teacher_reply}</p>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      </div>

      {/* Tiến độ */}
      <div role="tabpanel" id="panel-progress" aria-labelledby="tab-progress" hidden={activeTab !== "progress"}>
        <section className="learn-box">
          <h2>Tiến độ sinh viên theo mục tiêu</h2>
          {progressPanel}
        </section>
      </div>
    </div>
  );
}
