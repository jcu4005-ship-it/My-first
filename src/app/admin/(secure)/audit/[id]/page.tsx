import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/layout/back-link";
import { Facts } from "@/components/shell/facts";
import { actorLabel, auditLabel } from "@/config/audit-labels";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "감사 기록 상세" };
export const instant = false;

export default async function AdminAuditDetailPage({ params }: PageProps<"/admin/audit/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/audit/${id}`);
  if (!/^\d{1,18}$/.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const { data: log } = await supabase.from("audit_logs").select("id, actor_id, actor_kind, action, target_type, target_id, before, after, reason, created_at").eq("id", Number(id)).maybeSingle();
  if (!log) notFound();
  return (
    <div className="max-w-3xl" data-testid="audit-detail">
      <BackLink href="/admin/audit" label="감사 기록" />
      <h1 className="mt-1">{auditLabel(log.action)}</h1>
      <Facts items={[["때", formatDateTime(log.created_at)], ["사유", log.reason], ["한 사람", `${actorLabel(log.actor_kind)} ${log.actor_id ?? ""}`], ["처리 이름", log.action], ["대상", `${log.target_type ?? ""} ${log.target_id ?? ""}`.trim()], ["바꾸기 전", log.before && JSON.stringify(log.before)], ["바꾼 뒤", log.after && JSON.stringify(log.after)]]} />
    </div>
  );
}
