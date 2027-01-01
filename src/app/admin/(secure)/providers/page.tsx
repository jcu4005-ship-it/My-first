import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Dot } from "@/components/layout/dot";
import { Facts } from "@/components/shell/facts";
import { Go } from "@/components/ui/go";
import { SERVICE_ICON, serviceHue } from "@/config/service-icons";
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
      <h1 className="mb-6">메이트 입점 심사</h1>
      <AdminTabs label="지원서 상태" items={TABS.map((t) => ({ href: `/admin/providers?tab=${t.key}`, name: t.label, count: apps.filter((a) => inTab(a.status, t.key)).length, on: tab === t.key }))} />

      {shown.length === 0 ? (
        <p className="mb-10 text-sm text-muted-foreground" data-testid="empty-state">해당 상태의 지원서가 없어요.</p>
      ) : (
        <ul className="mb-12 flex flex-col gap-3">
          {shown.map((a) => (
            <li key={a.id}>
              <Link href={`/admin/providers/${a.id}`} className="item" data-testid="provider-application" data-name={a.display_name}>
                <Dot icon={SERVICE_ICON[a.category_slug ?? ""]} name={a.display_name} hue={serviceHue(a.category_slug)} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="item-name">{a.display_name || "(이름 없음)"}</span><StatusPill tone={a.status === "approved" ? "ok" : a.status === "rejected" ? "muted" : "warn"}>{PROVIDER_STATUS_LABEL[a.status]}</StatusPill></span>
                  <Facts items={[["직군", catName(a.category_slug)], ["한 줄 소개", a.headline], ["신청일", a.submitted_at && formatYmd(a.submitted_at)]]} />
                </span>
                <Go />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-3 font-semibold">입점한 메이트 {approved.length}명</h2>
      <ul className="flex flex-col gap-2 text-sm">
        {approved.map((p) => (
          <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-3.5 border px-4 py-3" data-testid="provider-row" data-name={p.display_name}>
            <Dot icon={SERVICE_ICON[p.category_slug]} name={p.display_name} hue={serviceHue(p.category_slug)} /><div className="min-w-0 flex-1"><p className="item-name">{p.display_name}</p><Facts items={[["직군", catName(p.category_slug)], ["검증", VERIFICATION_LABEL[p.verification_level]]]} /></div>
            {appByUser.get(p.user_id) && (
              <Link href={`/admin/providers/${appByUser.get(p.user_id)}`} className="btn">관리하기</Link>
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
                <span className="item-name">{p.display_name}</span>
                {appByUser.get(p.user_id) && <Link href={`/admin/providers/${appByUser.get(p.user_id)}`} className="btn">관리하기</Link>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
