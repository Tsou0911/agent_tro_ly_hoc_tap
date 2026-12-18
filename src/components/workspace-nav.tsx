"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ClipboardList, LayoutDashboard, LogOut, MessagesSquare, Mic, BookOpenText, KeyRound, Library } from "lucide-react";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { vi } from "@/lib/i18n/vi";
import type { Role } from "@/types/database";

export function WorkspaceNav({role,name,openEscalations}:{role:Role;name:string;openEscalations?:number}) {
  const pathname=usePathname();
  const router=useRouter();
  const [error,setError]=useState("");
  const items=role==="teacher" ? [
    {href:"/teacher",label:vi.workspace.classes,Icon:LayoutDashboard},{href:"/teacher/tests",label:vi.workspace.tests,Icon:ClipboardList},{href:"/teacher/escalations",label:vi.workspace.inbox,Icon:MessagesSquare},{href:"/teacher/ai",label:vi.workspace.aiConnection,Icon:KeyRound}
  ] : [
    {href:"/student",label:vi.workspace.week,Icon:LayoutDashboard},{href:"/student/tutor",label:vi.workspace.tutor,Icon:BookOpenText},{href:"/student/materials",label:vi.workspace.materials,Icon:Library},{href:"/student/practice",label:vi.workspace.practice,Icon:Mic},{href:"/student/tests",label:vi.workspace.tests,Icon:ClipboardList}
  ];
  async function signOut() {
    const {error}=await createClient().auth.signOut({scope:"local"});
    if (error) {setError(vi.workspace.signOutFailed);return;}
    router.replace("/login");router.refresh();
  }
  return <><div className="workspace-role">{role==="teacher"?vi.workspace.teacher:vi.workspace.student}</div><nav aria-label={vi.workspace.navigationLabel}>{items.map(({href,label,Icon})=>{
    const section=href==="/teacher" ? "/teacher/groups" : href;
    const active=pathname===href || (href!=="/student" && pathname.startsWith(section+"/"));
    const showBadge=href==="/teacher/escalations" && typeof openEscalations==="number" && openEscalations>0;
    return <Link href={href} key={href} aria-current={active?"page":undefined}><Icon size={18}/><span>{label}</span>{showBadge && <span className="learn-badge ml-auto shrink-0" data-tone="warn" aria-label={vi.teacherGroups.openQuestionsAria(openEscalations)}>{openEscalations}</span>}</Link>;
  })}</nav><div className="workspace-account"><span>{name}</span><button title={vi.workspace.signOut} aria-label={vi.workspace.signOut} onClick={signOut}><LogOut size={18}/></button>{error && <small role="status">{error}</small>}</div></>;
}
