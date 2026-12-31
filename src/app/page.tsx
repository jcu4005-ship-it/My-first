import { Blue } from "@/components/layout/blue";
import { EventHome } from "@/components/layout/event-home";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getCategoryTree } from "@/lib/categories/queries";
import { EMPTY_TREE, openEvents } from "@/lib/categories/tree";

/* 첫 화면: 열려 있는 첫 행사(지금은 웨딩)의 홈을 바로 보여 준다. 다른 행사는 오른쪽 위에서 바꾼다 (2026-12-31 대표 지시). */
export const instant = false;

export default async function Home() {
  const tree = await getCategoryTree().catch(() => EMPTY_TREE);
  const event = openEvents(tree)[0];
  if (event) return <EventHome tree={tree} event={event} />;
  return (
    <Blue className="cust">
      <SiteHeader simple />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5"><h1 data-testid="home-title">누구를 찾으세요?</h1><p className="mt-4">행사 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p></main>
      <SiteFooter />
    </Blue>
  );
}
