import type { Metadata } from "next";

import { Facts } from "@/components/shell/facts";
import { Go } from "@/components/ui/go";
import { auditLabel } from "@/config/audit-labels";
import { requireAdmin } from "@/lib/auth/guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "감사 기록" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

export default async function Page() {
  await requireAdmin("/admin/audit");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_id, actor_kind, action, target_type, target_id, before, after, reason, created_at")
    .order("id", { ascending: false })
    .limit(100);
  return (
    <div>
      <h1 className="mb-2">감사 기록</h1>
      <p className="mb-6 text-sm text-muted-foreground">최근 100건입니다. 이 기록은 누구도 수정하거나 삭제할 수 없습니다.</p>
      {error && <p role="alert" className="text-sm text-destructive">감사 기록을 불러오지 못했습니다.</p>}
    <ol className="flex flex-col gap-2 text-sm" data-testid="audit-list">
      {(data ?? []).map((log) => (
        <li key={log.id} className="border p-3" data-testid="audit-row" data-action={log.action}>
          <div className="flex flex-wrap justify-between gap-2">
            <span className="item-name">{auditLabel(log.action)}</span>
            <time className="text-xs text-muted-foreground">{formatDateTime(log.created_at)}</time>
          </div>
          {log.reason && <p className="mt-1">사유: {log.reason}</p>}
          <details className="mt-1">
            <summary className="row min-h-11!">자세한 기록 보기<Go /></summary>
            <Facts items={[["처리 이름", log.action], ["한 사람", `${log.actor_kind} ${log.actor_id ?? ""}`], ["대상", `${log.target_type ?? ""} ${log.target_id ?? ""}`], ["바꾸기 전", log.before && JSON.stringify(log.before)], ["바꾼 뒤", log.after && JSON.stringify(log.after)]]} />
          </details>
        </li>
      ))}
    </ol>
    </div>
  );
}
