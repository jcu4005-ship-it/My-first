import type { Metadata } from "next";
import { CalendarCheck, MessageCircle, PackageCheck, Receipt, ScrollText, Store, UserRound, type LucideIcon } from "lucide-react";

import { actorLabel, auditLabel } from "@/config/audit-labels";
import { Help } from "@/components/shell/help";
import { Dot } from "@/components/layout/dot";
import { LineRow } from "@/components/shell/line-row";
import type { Hue } from "@/config/service-icons";
import { requireAdmin } from "@/lib/auth/guards";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "감사 기록" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

/** 무엇에 관한 기록인지 그림으로 */
function faceOf(action: string): { icon: LucideIcon; hue: Hue } {
  if (/^(pii|member|role|profile|user)/.test(action)) return { icon: UserRound, hue: "sky" };
  if (/provider/.test(action)) return { icon: Store, hue: "sage" };
  if (/pay|refund|fee|quote/.test(action)) return { icon: Receipt, hue: "lilac" };
  if (/reserv|order|plan/.test(action)) return { icon: CalendarCheck, hue: "rose" };
  if (/product|review/.test(action)) return { icon: PackageCheck, hue: "peach" };
  if (/support|dispute/.test(action)) return { icon: MessageCircle, hue: "sky" };
  return { icon: ScrollText, hue: "butter" };
}

export default async function Page() {
  await requireAdmin("/admin/audit");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_kind, action, reason, created_at")
    .order("id", { ascending: false })
    .limit(100);
  return (
    <div>
      <h1 className="mb-2">감사 기록</h1>
      <Help lead="최근 100건을 보여 줍니다."><p>이 기록은 누구도 고치거나 지울 수 없습니다.</p><p>누르면 누가 무엇을 바꿨는지 볼 수 있습니다.</p></Help>
      {error && <p role="alert" className="text-sm text-destructive">감사 기록을 불러오지 못했습니다.</p>}
      <ol className="line-list" data-testid="audit-list">
        {(data ?? []).map((log) => (
          <LineRow key={log.id} href={`/admin/audit/${log.id}`} name={auditLabel(log.action)} face={<Dot {...faceOf(log.action)} />} data-testid="audit-row" data-action={log.action} sub={[formatDateTime(log.created_at), actorLabel(log.actor_kind), log.reason]} />
        ))}
      </ol>
    </div>
  );
}
