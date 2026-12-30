import type { Metadata } from "next";
import Link from "next/link";

import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { getCategoryTreeForAdmin, type AdminCategory } from "@/lib/categories/queries";
import { CATEGORY_STATUS_LABEL, groupCategories, type CategoryNode } from "@/lib/categories/tree";
import { cn } from "@/lib/utils";

import { CategoryForm } from "./category-form";
import { EventServicesForm } from "./event-services-form";

export const metadata: Metadata = { title: "카테고리 관리" };
export const instant = false;

const KINDS = [{ key: "event", label: "행사" }, { key: "service", label: "직군" }] as const;
type Kind = (typeof KINDS)[number]["key"];

function Row({ c, kind, child }: { c: AdminCategory; kind: Kind; child?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm", child && "pl-5")} data-testid="admin-category" data-slug={c.slug} data-status={c.status}>
      <span className={child ? "" : "font-semibold"}>{c.name}</span>
      <StatusPill tone={c.status === "open" ? "ok" : c.status === "coming_soon" ? "warn" : "muted"}>{CATEGORY_STATUS_LABEL[c.status]}</StatusPill>
      <span className="text-muted-foreground">메이트 {c.mate_count}명 · 공개 상품 {c.product_count}개</span>
      <Link href={`/admin/categories?kind=${kind}&edit=${c.slug}`} className="ml-auto inline-flex min-h-11 items-center px-2 underline underline-offset-4" aria-label={`${c.name} 고치기`}>고치기</Link>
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
  const back = `/admin/categories?kind=${kind}`;

  return (
    <div data-testid="admin-categories">
      <h1 className="mb-3 font-display text-3xl font-bold">카테고리 관리</h1>
      <p className="mb-6 max-w-2xl text-sm leading-relaxed text-muted-foreground">
        행사와 직군은 따로 관리해요. &lsquo;준비 중&rsquo;은 고객에게 이름만 보이고 메이트는 미리 고를 수 있어요. &lsquo;숨김&rsquo;은 새로 고를 수 없어요. 어느 쪽이든 이미 등록한 메이트와 상품은 지워지지 않아요. 행사마다 보여 줄 직군은 행사의 &lsquo;고치기&rsquo;에서 정해요. 새 직군을 추가하면 거기서 켜야 고객에게 보여요.
      </p>
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="카테고리 종류">
        {KINDS.map((k) => (
          <Link key={k.key} href={`/admin/categories?kind=${k.key}`} aria-current={kind === k.key ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center border px-3 text-sm", kind === k.key ? "w5 border-foreground border-b-[3px]" : "text-muted-foreground hover:border-foreground")}>{k.label}</Link>
        ))}
        <Link href={`${back}&add=1`} className="ml-auto inline-flex min-h-11 items-center border px-3 text-sm hover:border-foreground" data-testid="category-add">새 {kind === "event" ? "행사" : "직군"} 추가</Link>
      </nav>

      {editing || sp.add ? (
        <>
        <section className="max-w-lg border p-5" data-testid="category-editor">
          <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{editing ? `${editing.name} 고치기` : `새 ${kind === "event" ? "행사" : "직군"} 추가`}</h2><Link href={back} className="text-sm underline underline-offset-4">목록으로</Link></div>
          <CategoryForm key={editing?.slug ?? `new-${sp.parent ?? ""}`} kind={kind} row={editing} parent={sp.parent}
            parents={tops.filter((t) => t.slug !== editing?.slug).map((t) => ({ slug: t.slug, name: t.name }))} hasChildren={rows.some((c) => c.parent_slug === editing?.slug)} />
        </section>
        {kind === "event" && editing && (
          <EventServicesForm key={editing.slug} event={editing.slug} name={editing.name} groups={groupCategories(tree.services as CategoryNode[], ["open", "coming_soon"], tree.event_services[editing.slug])} selected={tree.event_services[editing.slug] ?? []} />
        )}
        </>
      ) : (
        <ul className="divide-y border-y" data-testid="category-list">
          {tops.map((t) => (
            <li key={t.slug} className="py-2">
              <Row c={t} kind={kind} />
              {rows.filter((c) => c.parent_slug === t.slug).map((c) => <Row key={c.slug} c={c} kind={kind} child />)}
              <Link href={`${back}&add=1&parent=${t.slug}`} className="ml-5 inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4">{t.name}에 세부 {kind === "event" ? "행사" : "직군"} 추가</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
