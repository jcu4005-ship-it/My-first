import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";

import { StatusPill } from "@/components/forms/controls";
import { AdminSearch, hit, readQ } from "@/components/shell/admin-search";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Dot } from "@/components/layout/dot";
import { LineHead } from "@/components/shell/line-head";
import { LineRow } from "@/components/shell/line-row";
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
  const sp = (await searchParams) as { status?: string; q?: string };
  const status = (["open", "answered", "closed", "all"].includes(sp.status ?? "") ? sp.status : "open") as SupportStatus | "all";
  const q = readQ(sp.q);
  const tickets = (await listTicketsForAdmin(status === "all" ? undefined : status)).filter((t) => hit(q, t.subject, t.nickname, SUPPORT_CATEGORY_LABEL[t.category]))
    .sort((a, b) => Number(b.category === "safety" && b.status === "open") - Number(a.category === "safety" && a.status === "open")); // 안전 문의가 먼저
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1>문의함</h1>
        <Help lead="회원이 보낸 1:1 문의입니다." className="mt-2"><p>답변하면 회원에게 알림이 가고 감사 기록이 남습니다.</p><p>회원 이메일과 연락처는 여기서 보이지 않습니다.</p></Help>
      </div>
      <div>
      <AdminSearch action="/admin/support" q={q} label="문의 검색" placeholder="제목, 보낸 사람, 분야" keep={{ status }} />
      <AdminTabs label="상태" items={TABS.map((t) => ({ href: `/admin/support?${new URLSearchParams([["status", t.value ?? "all"], ...(q ? [["q", q]] : [])])}`, name: t.label, on: status === (t.value ?? "all") }))} />
      </div>
      {tickets.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="empty-state">{q ? `"${q}"에 맞는 문의가 없습니다.` : "이 상태의 문의가 없습니다."}</p>
      ) : (
        <div><LineHead name="제목" cols={["분야", "보낸 사람", "마지막 글"]} />
        <ul className="line-list">
          {tickets.map((t) => (
            <LineRow key={t.id} href={`/admin/support/${t.id}`} name={t.subject} face={<Dot icon={MessageCircle} hue={t.category === "safety" ? "peach" : t.status === "open" ? "butter" : "sky"} />} data-testid="admin-ticket-row" data-subject={t.subject}
              status={<><StatusPill tone={SUPPORT_STATUS_TONE[t.status]}>{SUPPORT_STATUS_LABEL[t.status]}</StatusPill>{t.category === "safety" && <StatusPill tone="warn">우선 확인</StatusPill>}</>}
              sub={[SUPPORT_CATEGORY_LABEL[t.category], t.nickname, formatShortDateTime(t.last_message_at)]} />
          ))}
        </ul></div>
      )}
    </div>
  );
}
