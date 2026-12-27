import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { configured } from "@/lib/supabase/config";
import type { Role } from "@/types/database";
import { Brand } from "./brand";
import { WorkspaceNav } from "./workspace-nav";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";

export async function WorkspaceLayout({role,children}:{role:Role;children:React.ReactNode}) {
  return withRequestLocale(async () => {
    if (!configured()) redirect("/login");
    const db=await createClient();
    const {data:{user}}=await db.auth.getUser();
    if (!user) redirect("/login");
    const {data:profile,error}=await db.from("profiles").select("full_name,nickname,role").eq("id",user.id).single();
    if (error || !profile) throw new Error(vi.workspace.profileUnavailable);
    if (profile.role!==role) redirect("/"+profile.role);
    let openEscalations: number | undefined;
    if (role==="teacher") {
      try {
        const {count,error:escError}=await db.from("escalations").select("id",{count:"exact",head:true}).eq("status","open");
        openEscalations=!escError && typeof count==="number" ? count : 0;
      } catch {
        openEscalations=0;
      }
    }
    return <div className="workspace-shell"><aside className="workspace-sidebar"><Brand/><WorkspaceNav role={role} name={(role==="student" && profile.nickname) || profile.full_name || vi.workspace.account} openEscalations={openEscalations}/></aside><div className="workspace-main">{children}</div></div>;
  });
}
