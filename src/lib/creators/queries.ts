import "server-only";

import { creatorStep, type CreatorStep, type HostAppStatus, type InviteInfo } from "@/lib/creators/progress";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CreatorApplicationRow = {
  id: string;
  applied_at: string;
  name: string;
  field: string;
  strength: string;
  experience: string;
  motivation: string;
  link_url: string | null;
  wished_activity: string | null;
  consented_at: string;
  status: string;
  status_changed_at: string;
  updated_at: string;
  applicant_id: string | null;
};

export type CreatorNoteRow = { id: number; kind: string; body: string; author_id: string | null; created_at: string };

// 연락처(contact_phone)는 일부러 뺌: 표에서 직접 읽을 수 없고 관리자 함수(admin_creator_application_contact)로만 열람
const SELECT = "id, applied_at, name, field, strength, experience, motivation, link_url, wished_activity, consented_at, status, status_changed_at, updated_at, applicant_id";

/** 관리자: 지원 목록 (RLS: 관리자 2단계 인증만) */
export async function listCreatorApplications(): Promise<CreatorApplicationRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("creator_applications").select(SELECT).order("applied_at", { ascending: false }).limit(500);
  if (error) throw new Error(`메이트 지원 목록 조회 실패: ${error.message}`);
  return (data ?? []) as CreatorApplicationRow[];
}

export async function getCreatorApplication(id: string): Promise<CreatorApplicationRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("creator_applications").select(SELECT).eq("id", id).maybeSingle();
  return data as CreatorApplicationRow | null;
}

export async function listCreatorNotes(applicationId: string): Promise<CreatorNoteRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("creator_application_notes")
    .select("id, kind, body, author_id, created_at")
    .eq("application_id", applicationId)
    .order("created_at", { ascending: false });
  return (data ?? []) as CreatorNoteRow[];
}

/** 관리자: 지원서마다 초대·가입·메이트 지원서 진행 단계 (지원서 id → 단계). 관리자 2단계 인증 RLS로만 읽힘 */
export async function creatorProgress(apps: Pick<CreatorApplicationRow, "id" | "applicant_id">[]): Promise<Map<string, CreatorStep>> {
  const out = new Map<string, CreatorStep>();
  if (apps.length === 0) return out;
  const supabase = await createSupabaseServerClient();
  const applicantIds = apps.flatMap((a) => (a.applicant_id ? [a.applicant_id] : []));
  const [inv, host] = await Promise.all([
    supabase.from("invite_codes").select("creator_application_id, is_active, used_count, max_uses, expires_at").in("creator_application_id", apps.map((a) => a.id)),
    applicantIds.length
      ? supabase.from("host_applications").select("applicant_id, status, created_at").in("applicant_id", applicantIds).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { applicant_id: string; status: string }[] }),
  ]);
  const invites = new Map<string, InviteInfo[]>();
  for (const r of (inv.data ?? []) as (InviteInfo & { creator_application_id: string })[]) {
    invites.set(r.creator_application_id, [...(invites.get(r.creator_application_id) ?? []), r]);
  }
  const latestHost = new Map<string, HostAppStatus>();
  for (const r of (host.data ?? []) as { applicant_id: string; status: HostAppStatus }[]) {
    if (!latestHost.has(r.applicant_id)) latestHost.set(r.applicant_id, r.status); // 최신순으로 받았으니 처음 것이 가장 최근
  }
  for (const a of apps) {
    const step = creatorStep(a.applicant_id, invites.get(a.id) ?? [], a.applicant_id ? latestHost.get(a.applicant_id) ?? null : null);
    if (step) out.set(a.id, step);
  }
  return out;
}
