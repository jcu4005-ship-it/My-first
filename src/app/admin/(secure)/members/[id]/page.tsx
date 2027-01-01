import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { StatusPill } from "@/components/forms/controls";
import { Dot } from "@/components/layout/dot";
import { BackLink } from "@/components/layout/back-link";
import { Facts } from "@/components/shell/facts";
import { requireAdmin } from "@/lib/auth/guards";
import { formatYmd } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { revealMemberEmailAction } from "../../actions";
import { RevealForm } from "../../reveal-form";
import { MEMBER_STATUS_LABEL, MEMBER_STATUS_TONE, roleNames, type AdminMember } from "../labels";
import { MemberActions } from "../member-actions";

export const metadata: Metadata = { title: "회원 상세" };
export const instant = false;

export default async function AdminMemberPage({ params }: PageProps<"/admin/members/[id]">) {
  const { id } = await params;
  const admin = await requireAdmin(`/admin/members/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const { data: profile } = await supabase.from("profiles").select("nickname").eq("id", id).maybeSingle();
  if (!profile) notFound();
  // 목록과 같은 함수로 읽는다: 이메일은 DB에서 가려서 오고, 조회는 감사 기록에 남는다
  const { data } = await supabase.rpc("admin_list_members", { p_search: profile.nickname, p_limit: 200, p_offset: 0 });
  const m = ((data ?? []) as AdminMember[]).find((x) => x.id === id);
  if (!m) notFound();
  return (
    <div className="max-w-3xl" data-testid="member-detail">
      <BackLink href="/admin/members" label="회원" />
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <Dot name={m.nickname} /><h1>{m.nickname}</h1>
        <StatusPill tone={MEMBER_STATUS_TONE[m.status]}>{MEMBER_STATUS_LABEL[m.status]}</StatusPill>
      </div>
      <Facts items={[["역할", <span key="r" data-testid="member-roles">{roleNames(m.roles)}</span>], ["가입일", formatYmd(m.created_at)]]} />
      <section className="pane mt-4 p-5"><h2>이메일</h2><RevealForm action={revealMemberEmailAction} targetId={m.id} masked={m.email} label="이메일" testId="email-reveal" /></section>
      {m.id !== admin.id && <MemberActions userId={m.id} roles={m.roles} status={m.status} />}
    </div>
  );
}
