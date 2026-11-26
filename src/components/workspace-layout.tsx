import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { configured } from "@/lib/supabase/config";
import type { Role } from "@/types/database";
import { Brand } from "./brand";
import { WorkspaceNav } from "./workspace-nav";
import { vi } from "@/lib/i18n/vi";

export async function WorkspaceLayout({role,children}:{role:Role;children:React.ReactNode}) {
  if (!configured()) redirect("/login");
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if (!user) redirect("/login");
  const {data:profile,error}=await db.from("profiles").select("full_name,role").eq("id",user.id).single();
  if (error || !profile) throw new Error(vi.workspace.profileUnavailable);
  if (profile.role!==role) redirect("/"+profile.role);
  return <div className="workspace-shell"><aside className="workspace-sidebar"><Brand/><WorkspaceNav role={role} name={profile.full_name || vi.workspace.account}/></aside><div className="workspace-main">{children}</div></div>;
}
