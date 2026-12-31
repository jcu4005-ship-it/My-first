import { Blue } from "@/components/layout/blue";
import { EventList } from "@/components/layout/event-list";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { eventSceneOf, mood } from "@/config/mood";
import { getCategoryTree } from "@/lib/categories/queries";
import { EMPTY_TREE, groupCategories } from "@/lib/categories/tree";

/* 첫 화면: 어떤 행사인지부터 고른다. 고르면 그 행사 홈(/events/..)으로 가고, 그 뒤로는 그 행사에 필요한 메이트만 보인다. */
export const instant = false;

export default async function Home() {
  const tree = await getCategoryTree().catch(() => EMPTY_TREE);
  const events = groupCategories(tree.events, ["open", "coming_soon"]);
  const own = events.find((e) => e.status === "open" && e.image_path); // 관리자가 올린 행사 사진이 있으면 그것을 먼저 쓴다
  return (
    <Blue className="relative [&_footer]:mt-0">
      <SiteHeader overlay />
      <main className="flex-1 overflow-x-clip">
        <EventList
          scene={own ? eventSceneOf(own.slug, own.image_path) : { src: mood("banquet"), at: "50% 38%" }}
          events={events.map((e) => ({ slug: e.slug, name: e.name, open: e.status === "open" }))}
          title={<h1 className="text-[30px]! leading-[1.45]! lg:text-[44px]!" data-testid="home-title">어떤 행사를<br />준비하시나요</h1>}
        />
      </main>
      <SiteFooter />
    </Blue>
  );
}
