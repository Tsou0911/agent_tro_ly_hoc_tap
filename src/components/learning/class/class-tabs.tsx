"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { vi } from "@/lib/i18n/vi";
import { AimsPanel } from "./aims-panel";
import { MaterialsPanel } from "./materials-panel";
import { MembersPanel } from "./members-panel";
import { QuestionsPanel } from "./questions-panel";
import { InsightsPanel } from "./insights-panel";
import { ReportPanel } from "./report-panel";
import { TestsPanel } from "./tests-panel";
import {
  GROUP_TAB_KEYS,
  type GroupAimItem,
  type GroupEscalationItem,
  type GroupMaterialItem,
  type GroupMemberItem,
  type GroupSettingsItem,
  type GroupTabKey,
  type GroupTestItem,
} from "./types";

interface ClassTabsProps {
  groupId: string;
  joinCode: string;
  initialTab: GroupTabKey;
  nowIso: string;
  members: GroupMemberItem[];
  settings: GroupSettingsItem;
  aims: GroupAimItem[];
  materials: GroupMaterialItem[];
  tests: GroupTestItem[];
  escalations: GroupEscalationItem[];
  openEscalationCount: number;
  progressPanel: ReactNode;
}

const t = vi.classTabs;

export function ClassTabs(props: ClassTabsProps) {
  const { groupId, initialTab, openEscalationCount } = props;
  const [activeTab, setActiveTab] = useState<GroupTabKey>(initialTab);
  const tabRefs = useRef<Partial<Record<GroupTabKey, HTMLButtonElement | null>>>({});

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  function selectTab(next: GroupTabKey) {
    setActiveTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    const last = GROUP_TAB_KEYS.length - 1;
    const target =
      event.key === "ArrowRight" ? (currentIndex + 1) % GROUP_TAB_KEYS.length
      : event.key === "ArrowLeft" ? (currentIndex + last) % GROUP_TAB_KEYS.length
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (target === null) return;
    event.preventDefault();
    const nextKey = GROUP_TAB_KEYS[target];
    selectTab(nextKey);
    tabRefs.current[nextKey]?.focus();
  }

  const panels: Record<GroupTabKey, ReactNode> = {
    members: (
      <MembersPanel groupId={groupId} joinCode={props.joinCode} members={props.members} settings={props.settings} nowIso={props.nowIso} />
    ),
    aims: <AimsPanel groupId={groupId} aims={props.aims} nowIso={props.nowIso} />,
    materials: <MaterialsPanel groupId={groupId} materials={props.materials} />,
    tests: <TestsPanel groupId={groupId} tests={props.tests} />,
    questions: <QuestionsPanel groupId={groupId} escalations={props.escalations} openCount={openEscalationCount} />,
    progress: (
      <section className="learn-box">
        <h2>{t.progressHeading}</h2>
        {props.progressPanel}
      </section>
    ),
    report: (
      <>
        <ReportPanel groupId={groupId} />
        <InsightsPanel groupId={groupId} />
      </>
    ),
  };

  return (
    <div className="learn-list">
      <div role="tablist" aria-label={t.label} className="class-tabs">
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
              <span>{t.tabs[key]}</span>
              {key === "questions" && (
                <span
                  aria-label={t.openCount(openEscalationCount)}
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

      {GROUP_TAB_KEYS.map((key) => (
        <div key={key} role="tabpanel" id={`panel-${key}`} aria-labelledby={`tab-${key}`} hidden={activeTab !== key}>
          {panels[key]}
        </div>
      ))}
    </div>
  );
}
