"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpenCheck, ClipboardList, GraduationCap, KeyRound, LayoutDashboard, LogOut, MessagesSquare, UserRound } from "lucide-react";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { vi } from "@/lib/i18n/vi";
import { LanguageSwitcher } from "@/lib/i18n/client";
import type { Role } from "@/types/database";

const CLASSROOM_LEGACY_PREFIXES = [
  "/student/classes",
  "/student/materials",
  "/student/practice",
  "/student/tests",
  "/student/tutor",
];

export function isStudentNavActive(href: string, pathname: string): boolean {
  if (href === "/student") return pathname === "/student";
  if (href === "/student/self-learn") {
    return pathname === "/student/self-learn" || pathname.startsWith("/student/self-learn/");
  }
  if (href === "/student/classes") {
    return CLASSROOM_LEGACY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function WorkspaceNav({ role, name, openEscalations }: { role: Role; name: string; openEscalations?: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const [error, setError] = useState("");
  const items = role === "teacher"
    ? [
        { href: "/teacher", label: vi.workspace.classes, Icon: LayoutDashboard },
        { href: "/teacher/tests", label: vi.workspace.tests, Icon: ClipboardList },
        { href: "/teacher/escalations", label: vi.workspace.inbox, Icon: MessagesSquare },
        { href: "/teacher/ai", label: vi.workspace.aiConnection, Icon: KeyRound },
      ]
    : [
        { href: "/student", label: vi.workspace.overview, Icon: LayoutDashboard },
        { href: "/student/self-learn", label: vi.workspace.selfLearn, Icon: BookOpenCheck },
        { href: "/student/classes", label: vi.workspace.classes, Icon: GraduationCap },
      ];

  async function signOut() {
    const { error: signOutError } = await createClient().auth.signOut({ scope: "local" });
    if (signOutError) {
      setError(vi.workspace.signOutFailed);
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      <div className="workspace-role">{role === "teacher" ? vi.workspace.teacher : vi.workspace.student}</div>
      <nav aria-label={vi.workspace.navigationLabel}>
        {items.map(({ href, label, Icon }) => {
          const active = role === "teacher"
            ? pathname === href || pathname.startsWith(`${href === "/teacher" ? "/teacher/groups" : href}/`)
            : isStudentNavActive(href, pathname);
          const showBadge = href === "/teacher/escalations" && typeof openEscalations === "number" && openEscalations > 0;
          return (
            <Link href={href} key={href} aria-current={active ? "page" : undefined}>
              <Icon size={18} />
              <span>{label}</span>
              {showBadge && (
                <span className="learn-badge ml-auto shrink-0" data-tone="warn" aria-label={vi.teacherGroups.openQuestionsAria(openEscalations)}>
                  {openEscalations}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="workspace-account">
        <span className="account-name">{role === "student" ? (
          <Link href="/student/profile" title={vi.profile.title} aria-label={name} aria-current={pathname === "/student/profile" ? "page" : undefined}>
            <UserRound size={18} aria-hidden="true" /><span>{name}</span>
          </Link>
        ) : <span>{name}</span>}</span>
        <LanguageSwitcher compact />
        <button title={vi.workspace.signOut} aria-label={vi.workspace.signOut} onClick={signOut}>
          <LogOut size={18} />
        </button>
        {error && <small role="status">{error}</small>}
      </div>
    </>
  );
}
