import { PickRow } from "@/components/ui/pick-row";
import { Sheet } from "@/components/ui/sheet";
import { groupCategories, openEvents, type CategoryNode, type CategoryTree } from "@/lib/categories/tree";

/** "웨딩 ⌄": 누르면 행사 목록이 올라온다. 준비 중인 행사는 이름만 보이고 고를 수 없다 */
export function EventSwitch({ tree, event, href, all }: { tree: CategoryTree; event: CategoryNode | undefined; href: (slug: string) => string; all?: string }) {
  const events = groupCategories(tree.events, ["open", "coming_soon"]).flatMap((g) => [g, ...g.children.filter((c) => c.status === "open")]);
  return (
    <Sheet label={event?.name ?? "전체 행사"} title="어떤 행사인가요?" testId="event-switch">
      <ul>
        {all && openEvents(tree).length > 1 && <li><PickRow href={all} on={!event}>전체 행사</PickRow></li>}
        {events.map((e) => (
          <li key={e.slug} data-testid="home-event" data-slug={e.slug} data-status={e.status}>
            {e.status === "open" ? <PickRow href={href(e.slug)} on={e.slug === event?.slug}>{e.name}</PickRow> : <p className="pick-row" data-off>{e.name}<span className="text-[14px]">준비 중</span></p>}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
