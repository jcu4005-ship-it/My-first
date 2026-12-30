import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { getCategoryTree } from "@/lib/categories/queries";
import { nameOf } from "@/lib/categories/tree";
import { formatYmd } from "@/lib/format";
import {
  PROVIDER_STATUS_LABEL,
  VERIFICATION_LABEL,
  listProviderApplicationsForAdmin,
  listProvidersForAdmin,
  type ApplicationStatus,
} from "@/lib/providers/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "메이트 입점 심사" };
export const instant = false;

const TABS: { key: ApplicationStatus | "open"; label: string }[] = [
  { key: "open", label: "처리 필요" },
  { key: "revision_requested", label: "수정 요청" },
  { key: "approved", label: "승인" },
  { key: "rejected", label: "반려" },
];

export default async function AdminProvidersPage({ searchParams }: PageProps<"/admin/providers">) {
  await requireAdmin("/admin/providers");
  const sp = (await searchParams) as { tab?: string };
  const tab = (TABS.find((t) => t.key === sp.tab)?.key ?? "open") as (typeof TABS)[number]["key"];
  const [apps, providers, tree] = await Promise.all([listProviderApplicationsForAdmin(), listProvidersForAdmin(), getCategoryTree()]);
  const catName = (slug: string | null) => nameOf(tree.services, slug) || "분야 없음";
  const inTab = (status: ApplicationStatus, key: string) => (key === "open" ? status === "submitted" || status === "reviewing" : status === key);
  const shown = apps.filter((a) => inTab(a.status, tab));
  const approved = providers.filter((p) => p.status === "approved");
  const suspended = providers.filter((p) => p.status === "suspended" && p.display_name !== "탈퇴한 메이트");
  // 승인된 지원서 → 관리 화면 이동용 (applicant_id → application id)
  const appByUser = new Map(apps.filter((a) => a.status === "approved").map((a) => [a.applicant_id, a.id]));

  return (
    <div>
      <h1 className="mb-6 font-display text-3xl font-bold">메이트 입점 심사</h1>
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="지원서 상태">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/providers?tab=${t.key}`} aria-current={tab === t.key ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center border px-3 text-sm", tab === t.key ? "w5 border-foreground border-b-[3px]" : "text-muted-foreground hover:border-foreground")}>
            {t.label} {apps.filter((a) => inTab(a.status, t.key)).length}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="mb-10 text-sm text-muted-foreground" data-testid="empty-state">해당 상태의 지원서가 없어요.</p>
      ) : (
        <ul className="mb-12 flex flex-col gap-3">
          {shown.map((a) => (
            <li key={a.id}>
              <Link href={`/admin/providers/${a.id}`} className="flex flex-col gap-2 border p-4 hover:border-foreground sm:flex-row sm:items-center sm:justify-between"
                data-testid="provider-application" data-name={a.display_name}>
                <span>
                  <span className="font-semibold">{a.display_name || "(이름 없음)"}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{catName(a.category_slug)}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{a.headline}</span>
                </span>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                  {a.submitted_at && formatYmd(a.submitted_at)}
                  <StatusPill tone={a.status === "approved" ? "ok" : a.status === "rejected" ? "muted" : "warn"}>{PROVIDER_STATUS_LABEL[a.status]}</StatusPill>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-3 font-semibold">입점한 메이트 {approved.length}명</h2>
      <ul className="flex flex-col gap-2 text-sm">
        {approved.map((p) => (
          <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-2 border px-4 py-3" data-testid="provider-row" data-name={p.display_name}>
            <span>{p.display_name} <span className="text-xs text-muted-foreground">· {catName(p.category_slug)} · {VERIFICATION_LABEL[p.verification_level]}</span></span>
            {appByUser.get(p.user_id) && (
              <Link href={`/admin/providers/${appByUser.get(p.user_id)}`} className="border px-3 py-1.5 text-xs font-semibold hover:border-foreground">검증·활동 관리</Link>
            )}
          </li>
        ))}
      </ul>
      {suspended.length > 0 && (
        <>
          <h2 className="mt-10 mb-3 font-semibold">활동 중지 {suspended.length}명</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {suspended.map((p) => (
              <li key={p.user_id} className="flex items-center justify-between border px-4 py-3" data-testid="provider-suspended-row" data-name={p.display_name}>
                <span>{p.display_name}</span>
                {appByUser.get(p.user_id) && <Link href={`/admin/providers/${appByUser.get(p.user_id)}`} className="text-xs underline underline-offset-4">관리</Link>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
