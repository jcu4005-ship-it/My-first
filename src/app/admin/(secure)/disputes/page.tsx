import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { AdminSearch, hit, readQ } from "@/components/shell/admin-search";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Facts } from "@/components/shell/facts";
import { Help } from "@/components/shell/help";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDate, formatDateTime } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DISPUTE_CATEGORY_LABEL, DISPUTE_STATUS_LABEL, listDisputesForAdmin } from "@/lib/products/disputes";

import { ChatViewer } from "./chat-viewer";
import { HandleForm } from "./handle-form";

export const metadata: Metadata = { title: "예약 분쟁" };
export const instant = false;

const TONE = { open: "accent", in_review: "warn", resolved: "ok", dismissed: "muted" } as const;

export default async function AdminDisputesPage({ searchParams }: PageProps<"/admin/disputes">) {
  await requireAdmin("/admin/disputes");
  const sp = (await searchParams) as { tab?: string; q?: string };
  const q = readQ(sp.q), keepQ = q ? [["q", q]] : [];
  const done = sp.tab === "done";
  const supabase = await createSupabaseServerClient();
  const canRead = Boolean((await supabase.from("app_settings").select("dispute_chat_enabled").maybeSingle()).data?.dispute_chat_enabled);
  const all = (await listDisputesForAdmin()).filter((d) => hit(q, d.product_title, d.customer_nickname, d.provider_name, d.body, DISPUTE_CATEGORY_LABEL[d.category], formatDate(d.event_day)));
  const active = all.filter((d) => d.status === "open" || d.status === "in_review");
  const closed = all.filter((d) => d.status === "resolved" || d.status === "dismissed");
  const rows = done ? closed : active;
  return (
    <div data-testid="admin-disputes">
      <h1 className="mb-6">예약 분쟁</h1>
      <Help lead="양쪽 내용을 확인하고 처리 기록을 남깁니다."><p>환불과 정산은 정책이 정해지기 전이라 이 화면에서 하지 않습니다.</p>{!canRead && <p data-testid="dispute-chat-off">예약 대화 열람은 법률 검토와 개인정보 안내가 끝날 때까지 꺼져 있습니다.</p>}</Help>
      <AdminSearch action="/admin/disputes" q={q} label="신고 검색" placeholder="상품, 고객, 메이트, 신고 내용" keep={{ tab: done ? "done" : undefined }} />
      <AdminTabs label="신고 상태" items={[{ href: `/admin/disputes?${new URLSearchParams(keepQ)}`, name: "진행 중", count: active.length, on: !done }, { href: `/admin/disputes?${new URLSearchParams([["tab", "done"], ...keepQ])}`, name: "처리 완료", count: closed.length, on: done }]} />
      {rows.length === 0 ? (
        <p className="border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="admin-disputes-empty">{q ? `"${q}"에 맞는 신고가 없습니다.` : done ? "처리 완료된 신고가 없습니다." : "진행 중인 신고가 없습니다."}</p>
      ) : (
        <ul className="border-t border-foreground">
          {rows.map((d) => (
            <li key={d.dispute_id} className="border-b border-[var(--rule)] py-5 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-x-10" data-testid="admin-dispute" data-status={d.status} data-body={d.body}>
              <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="item-name">{d.product_title}</span>
                <StatusPill tone={TONE[d.status]}>{DISPUTE_STATUS_LABEL[d.status]}</StatusPill>
              </div>
              <Facts items={[["행사일", formatDate(d.event_day)], ["고객", d.customer_nickname], ["메이트", d.provider_name], ["신고한 사람", d.opener_role === "customer" ? "고객" : "메이트"], ["접수한 때", formatDateTime(d.created_at)], ["처리한 때", d.handled_at && formatDateTime(d.handled_at)]]} />
              <Link href={`/admin/reservations?${new URLSearchParams([["q", `${d.event_day} ${d.customer_nickname} ${d.provider_name}`.slice(0, 60)]])}`} className="btn mt-3" data-testid="dispute-reservation">이 예약 찾아보기</Link>
              <p className="mt-3 text-sm font-medium">{DISPUTE_CATEGORY_LABEL[d.category]}</p>
              <p className="mt-1 whitespace-pre-line text-sm">{d.body}</p>
              {d.counter_statement ? <p className="mt-3 border-l-2 pl-3 text-sm text-muted-foreground">상대방 의견: {d.counter_statement}</p> : <p className="mt-3 text-xs text-muted-foreground">상대방 의견 없음</p>}
              {canRead && !done && <ChatViewer id={d.dispute_id} />}
              </div>
              <div>
              {d.admin_note && <p className="mt-3 text-sm">처리 메모: {d.admin_note}</p>}
              {(d.status === "open" || d.status === "in_review") && <HandleForm id={d.dispute_id} current={d.status} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
