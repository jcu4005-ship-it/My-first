import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { Dot } from "@/components/layout/dot";
import { AdminTabs } from "@/components/shell/admin-tabs";
import { Help } from "@/components/shell/help";
import { Go } from "@/components/ui/go";
import { categoryIcon } from "@/config/mood";
import { SERVICE_ICON, hueOf, serviceHue } from "@/config/service-icons";
import { requireAdmin } from "@/lib/auth/guards";
import { getCategoryTreeForAdmin, type AdminCategory } from "@/lib/categories/queries";
import { CATEGORY_STATUS_LABEL, groupCategories, type CategoryNode } from "@/lib/categories/tree";

import { CategoryForm } from "./category-form";
import { EventServicesForm } from "./event-services-form";

export const metadata: Metadata = { title: "카테고리 관리" };
export const instant = false;

const KINDS = [{ key: "event", label: "행사" }, { key: "service", label: "직군" }] as const;
type Kind = (typeof KINDS)[number]["key"];

const Status = ({ c }: { c: AdminCategory }) => <StatusPill tone={c.status === "open" ? "ok" : c.status === "coming_soon" ? "warn" : "muted"}>{CATEGORY_STATUS_LABEL[c.status]}</StatusPill>;

function Row({ c, kind, label }: { c: AdminCategory; kind: Kind; label?: string }) {
  return (
    <div className="flex items-center gap-3 py-2" data-testid="admin-category" data-slug={c.slug} data-status={c.status}>
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2"><span className="text-[17px]">{label ? `${label}: ${c.name}` : c.name}</span>{!label && <Status c={c} />}</span>
        {!label && <span className="block text-sm text-muted-foreground">메이트 {c.mate_count}명, 상품 {c.product_count}개</span>}
      </div>
      <Link href={`/admin/categories?kind=${kind}&edit=${c.slug}`} className="btn shrink-0" aria-label={`${c.name} 고치기`}>고치기</Link>
    </div>
  );
}

export default async function AdminCategoriesPage({ searchParams }: PageProps<"/admin/categories">) {
  await requireAdmin("/admin/categories");
  const sp = (await searchParams) as { kind?: string; edit?: string; add?: string; parent?: string };
  const kind: Kind = sp.kind === "service" ? "service" : "event";
  const tree = await getCategoryTreeForAdmin();
  const rows = kind === "event" ? tree.events : tree.services;
  const tops = rows.filter((c) => !c.parent_slug);
  const editing = rows.find((c) => c.slug === sp.edit);
  const word = kind === "event" ? "행사" : "직군";
  const back = `/admin/categories?kind=${kind}`;

  return (
    <div data-testid="admin-categories">
      <h1 className="mb-3">카테고리 관리</h1>
      <Help lead="큰 분류를 누르면 세부 항목이 펼쳐집니다.">
        <p>&lsquo;준비 중&rsquo;은 고객에게 이름만 보이고, 메이트는 미리 고를 수 있습니다.</p><p>&lsquo;숨김&rsquo;은 새로 고를 수 없습니다. 이미 등록한 메이트와 상품은 지워지지 않습니다.</p><p>행사마다 보여 줄 직군은 행사의 &lsquo;고치기&rsquo;에서 정합니다. 새 직군은 거기서 켜야 고객에게 보입니다.</p>
      </Help>
      <AdminTabs label="카테고리 종류" items={KINDS.map((k) => ({ href: `/admin/categories?kind=${k.key}`, name: k.label, on: kind === k.key }))} />
      {!editing && !sp.add && <Link href={`${back}&add=1`} className="btn mb-5" data-testid="category-add">새 {kind === "event" ? "행사" : "직군"} 추가하기</Link>}

      {editing || sp.add ? (
        <>
        <section className="max-w-lg border p-5" data-testid="category-editor">
          <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{editing ? `${editing.name} 고치기` : `새 ${kind === "event" ? "행사" : "직군"} 추가`}</h2><Link href={back} className="btn">목록으로 가기</Link></div>
          <CategoryForm key={editing?.slug ?? `new-${sp.parent ?? ""}`} kind={kind} row={editing} parent={sp.parent}
            parents={tops.filter((t) => t.slug !== editing?.slug).map((t) => ({ slug: t.slug, name: t.name }))} hasChildren={rows.some((c) => c.parent_slug === editing?.slug)} />
        </section>
        {kind === "event" && editing && (
          <EventServicesForm key={editing.slug} event={editing.slug} name={editing.name} groups={groupCategories(tree.services as CategoryNode[], ["open", "coming_soon"], tree.event_services[editing.slug])} selected={tree.event_services[editing.slug] ?? []} />
        )}
        </>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="category-list">
          {tops.map((t) => {
            const children = rows.filter((c) => c.parent_slug === t.slug);
            const hidden = children.filter((c) => c.status === "hidden");
            return (
              <li key={t.slug} className="pane px-4">
                <details>
                  <summary className="row py-3">
                    <Dot icon={SERVICE_ICON[children[0]?.slug] ?? categoryIcon(t.icon ?? "")} name={t.name} hue={SERVICE_ICON[children[0]?.slug] ? serviceHue(children[0].slug) : hueOf(t.name)} />
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2"><span className="item-name">{t.name}</span><Status c={t} /><span className="w-full text-sm text-muted-foreground">세부 {children.length - hidden.length}개, 메이트 {t.mate_count}명, 상품 {t.product_count}개</span></span><Go />
                  </summary>
                  <div className="pb-4">
                    <Row c={t} kind={kind} label="큰 분류" />
                    {children.filter((c) => c.status !== "hidden").map((c) => <Row key={c.slug} c={c} kind={kind} />)}
                    {hidden.length > 0 && (
                      <details className="border-y" data-testid="hidden-categories">
                        <summary className="row">숨긴 {word} 보기 ({hidden.length}개)<Go /></summary>
                        {hidden.map((c) => <Row key={c.slug} c={c} kind={kind} />)}
                      </details>
                    )}
                    <Link href={`${back}&add=1&parent=${t.slug}`} className="btn mt-3">{t.name}에 세부 {word} 추가하기</Link>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
