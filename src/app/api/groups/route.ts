import { randomInt } from "node:crypto";
import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { normalizeJoinCode } from "@/lib/auth-path";
import { vi } from "@/lib/i18n/vi";
import { viDict } from "@/lib/i18n/vi-dict";
import { findLanguage, LANGUAGES } from "@/lib/languages";

const create = z.object({
  name: z.string().trim().min(1).max(120),
  language: z.string().trim().min(1).max(80).transform((text, ctx) => {
    // The page sends a code (its labels are translated); what is stored is the Vietnamese name, whatever the teacher's UI language.
    const code = LANGUAGES.find((l) => l.code === text)?.code;
    if (!code && !findLanguage(text)) ctx.addIssue({ code: "custom" });
    return code ? viDict.languages[code] : text;
  }),
}).strict();
const join = z.object({
  join_code: z.string().transform(normalizeJoinCode).pipe(z.string().regex(/^(?:[A-Z0-9]{6}|[a-z0-9]{8})$/)),
}).strict();
// M6-02: at least one setting; regenerate_code issues a new join code, which revokes the old link and QR.
const settings = z.object({
  group_id: z.string().uuid(),
  join_mode: z.enum(["auto", "approval"]).optional(),
  invite_expires_at: z.string().datetime({ offset: true }).nullable().optional(),
  locked: z.boolean().optional(),
  regenerate_code: z.literal(true).optional(),
}).strict().refine((input) => Object.keys(input).length > 1);
// 8 characters: students can call join_group directly, where only the number of codes slows down guessing.
const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
// join_group raises these (P0001); each maps to a status and a code the join UI can show.
const joinErrors = new Map<string, [number, keyof typeof vi.groups.errors, string]>([
  ["invalid join code", [404, "invalidJoinCode", "INVALID_CODE"]],
  ["class locked", [403, "classLocked", "CLASS_LOCKED"]],
  ["invite expired", [410, "inviteExpired", "INVITE_EXPIRED"]],
]);

function generateJoinCode() {
  return Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
}

export function GET() {
  return respond(async () => {
    const { db } = await session();
    const result = await db.from("groups")
      .select("id,teacher_id,name,language,join_code,created_at")
      .order("created_at", { ascending: false });
    checkDb(result.error);
    return { groups: result.data };
  });
}

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session();
    const input = z.union([join, create]).parse(await jsonBody(req));
    if ("join_code" in input) {
      if (ctx.role !== "student") throw new HttpError(403, vi.groups.errors.unauthorizedJoin);
      const result = await ctx.db.rpc("join_group", { p_code: input.join_code }).single();
      const known = result.error?.code === "P0001" ? joinErrors.get(result.error.message) : undefined;
      if (known) throw new HttpError(known[0], vi.groups.errors[known[1]], known[2]);
      checkDb(result.error);
      return { id: result.data!.group_id, status: result.data!.status };
    }
    if (ctx.role !== "teacher") throw new HttpError(403, vi.groups.errors.teacherOnlyCreate);
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = await ctx.db.from("groups").insert({
        ...input, teacher_id: ctx.user.id, join_code: generateJoinCode(),
      }).select("id,join_code").single();
      if (result.error?.code === "23505") continue;
      checkDb(result.error);
      return result.data;
    }
    throw new HttpError(503, vi.groups.errors.createFailed);
  });
}

/** M6-02: class settings for the owning teacher (RLS policy groups_settings allows only these columns). */
export function PATCH(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const { group_id, regenerate_code, ...changes } = settings.parse(await jsonBody(req));
    await requireGroup(ctx, group_id);
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = await ctx.db.from("groups")
        .update(regenerate_code ? { ...changes, join_code: generateJoinCode() } : changes)
        .eq("id", group_id)
        .select("join_mode,invite_expires_at,locked,join_code")
        .single();
      if (regenerate_code && result.error?.code === "23505") continue;
      checkDb(result.error);
      return result.data;
    }
    throw new HttpError(503, vi.groups.errors.createFailed);
  });
}
