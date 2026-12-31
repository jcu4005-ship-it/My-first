import { Blue } from "@/components/layout/blue";
import { EventGrid } from "@/components/layout/event-grid";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { homeEventPhoto } from "@/config/mood";
import { getCategoryTree } from "@/lib/categories/queries";
import { EMPTY_TREE, groupCategories } from "@/lib/categories/tree";

/* 첫 화면: 어떤 행사인지부터 고른다. 고르면 그 행사 홈(/events/..)의 사진 직군으로 간다 (2026-12-31 대표 지시). */
export const instant = false;

export default async function Home() {
  const tree = await getCategoryTree().catch(() => EMPTY_TREE);
  const events = groupCategories(tree.events, ["open", "coming_soon"]);
  return (
    <Blue className="cust">
      <SiteHeader simple />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5">
        <h1 className="pt-1 pb-[18px] leading-[44px]!" data-testid="home-title">어떤 행사를 준비하세요?</h1>
        {events.length > 0
          ? <EventGrid events={events.map((e) => ({ slug: e.slug, name: e.name, includes: e.children.map((c) => c.name).join(", "), open: e.status === "open", photo: homeEventPhoto(e.slug, e.image_path) }))} />
          : <p>행사 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>}
      </main>
      <SiteFooter />
    </Blue>
  );
}
