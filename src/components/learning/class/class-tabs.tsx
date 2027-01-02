"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { vi } from "@/lib/i18n/vi";
import { AimsPanel } from "./aims-panel";
import { HintsPanel } from "./hints-panel";
import { MaterialsPanel } from "./materials-panel";
import { MembersPanel } from "./members-panel";
import { QuestionsPanel } from "./questions-panel";
import { InsightsPanel } from "./insights-panel";
import { ReportPanel } from "./report-panel";
import { TestsPanel } from "./tests-panel";
import type { AddProposals } from "../tests/test-builder";
import {
  GROUP_TAB_KEYS,
  type GroupAimItem,
  type GroupEscalationItem,
  type GroupHintItem,
  type GroupMaterialItem,
  type GroupMemberItem,
  type GroupQuestionItem,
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
  hints: GroupHintItem[];
  questions: GroupQuestionItem[];
  progressPanel: ReactNode;
}

const t = vi.classTabs;

export function ClassTabs(props: ClassTabsProps) {
  const { groupId, initialTab, openEscalationCount } = props;
  const [activeTab, setActiveTab] = useState<GroupTabKey>(initialTab);
  const addProposals = useRef<AddProposals>(null);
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
    materials: <MaterialsPanel groupId={groupId} materials={props.materials} onPick={(questions) => {
      addProposals.current?.(questions);
      selectTab("tests");
    }} />,
    tests: <TestsPanel groupId={groupId} tests={props.tests} addRef={addProposals} />,
    questions: <QuestionsPanel groupId={groupId} escalations={props.escalations} openCount={openEscalationCount} />,
    hints: <HintsPanel groupId={groupId} hints={props.hints} materials={props.materials} questions={props.questions} />,
    progress: (
      <section className="learn-box">
        <h2>{t.progressHeading}</h2>
        {props.progressPanel}
      </section>
    ),
    report: (
      <div className="learn-list">
        <ReportPanel groupId={groupId} />
        <InsightsPanel groupId={groupId} />
      </div>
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
            >
              <span>{t.tabs[key]}</span>
              {key === "questions" && (
                <span
                  aria-label={t.openCount(openEscalationCount)}
                  className="learn-badge"
                  data-tone={openEscalationCount > 0 ? "warn" : undefined}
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
