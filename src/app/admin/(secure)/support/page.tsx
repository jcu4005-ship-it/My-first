import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { StatusPill } from "@/components/forms/controls";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Dot } from "@/components/layout/dot";
import { Facts } from "@/components/shell/facts";
import { Go } from "@/components/ui/go";
import { Help } from "@/components/shell/help";
import { requireAdmin } from "@/lib/auth/guards";
import { formatShortDateTime } from "@/lib/format";
import { listTicketsForAdmin } from "@/lib/support/queries";
import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL, SUPPORT_STATUS_TONE, type SupportStatus } from "@/lib/support/types";

export const metadata: Metadata = { title: "문의함" };
export const instant = false;

const TABS: { value?: SupportStatus; label: string }[] = [
  { value: "open", label: "답변 대기" },
  { value: "answered", label: "답변 완료" },
  { value: "closed", label: "해결됨" },
  { label: "전체" },
];

export default async function AdminSupportPage({ searchParams }: PageProps<"/admin/support">) {
  await requireAdmin("/admin/support");
  const sp = (await searchParams) as { status?: string };
  const status = (["open", "answered", "closed", "all"].includes(sp.status ?? "") ? sp.status : "open") as SupportStatus | "all";
  const tickets = await listTicketsForAdmin(status === "all" ? undefined : status);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1>문의함</h1>
        <Help lead="회원이 보낸 1:1 문의입니다." className="mt-2"><p>답변하면 회원에게 알림이 가고 감사 기록이 남습니다.</p><p>회원 이메일과 연락처는 여기서 보이지 않습니다.</p></Help>
      </div>
      <AdminTabs label="상태" items={TABS.map((t) => ({ href: `/admin/support?status=${t.value ?? "all"}`, name: t.label, on: status === (t.value ?? "all") }))} />
      {tickets.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="empty-state">이 상태의 문의가 없어요.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {tickets.map((t) => (
            <li key={t.id}>
              <Link href={`/admin/support/${t.id}`} className="item" data-testid="admin-ticket-row" data-subject={t.subject}>
                <Dot icon={MessageCircle} hue={t.category === "safety" ? "peach" : t.status === "open" ? "butter" : "sky"} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="item-name break-keep">{t.subject}</span><StatusPill tone={SUPPORT_STATUS_TONE[t.status]}>{SUPPORT_STATUS_LABEL[t.status]}</StatusPill>{t.category === "safety" && <StatusPill tone="warn">우선 확인</StatusPill>}</span>
                  <Facts items={[["분야", SUPPORT_CATEGORY_LABEL[t.category]], ["보낸 사람", t.nickname], ["마지막 글", formatShortDateTime(t.last_message_at)]]} />
                </span>
                <Go />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
