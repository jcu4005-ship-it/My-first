import Link from "next/link";

import { Thumb } from "@/components/media/thumb";
import { Go } from "@/components/ui/go";
import { formatMonthDay, formatShort } from "@/lib/format";
import { listMates, type MateCard } from "@/lib/products/mates";
import { similarHref, similarRegions } from "@/lib/products/answer-due";
import type { MyReservation } from "@/lib/products/reservations";

type Missed = MyReservation & { category_slug: string };
const SHOWN = 3;

/** 같은 날짜, 같은 지역, 같은 직군에서 지금 예약할 수 있는 다른 메이트 */
async function find(r: Missed): Promise<MateCard[]> {
  const regions = similarRegions(r.regions);
  const found = await Promise.all((regions.length > 0 ? regions : [undefined]).map((region) => listMates({ category: r.category_slug, eventType: r.event_type_slug ?? undefined, region, day: r.event_day }).catch(() => ({ items: [] as MateCard[] }))));
  return [...new Map(found.flatMap((f) => f.items).filter((m) => m.slug !== r.provider_slug).map((m) => [m.slug, m])).values()].slice(0, SHOWN);
}

/** 메이트 쪽 사정으로 끝난 예약: 무슨 일이 있었는지와 바로 이어서 할 일 */
export async function SimilarMates({ r }: { r: Missed }) {
  const mates = await find(r);
  return (
    <section className="rounded-2xl bg-notice px-4 py-4 text-notice-foreground" data-testid="similar-mates" data-title={r.product_title}>
      <h2 className="text-[18px] leading-snug font-semibold! break-keep">{r.expired_at ? `${r.provider_name}님의 답이 없어 요청이 마감되었습니다` : r.ended_by === "admin" ? `${r.provider_name}님의 예약이 운영팀에서 취소되었습니다` : `${r.provider_name}님이 예약을 취소했습니다`}</h2>
      <p className="mt-1 text-[16px] break-keep">{formatMonthDay(r.event_day)}, {r.product_title}</p>
      {mates.length > 0 ? (
        <>
          <p className="mt-4 text-[16px] font-semibold!">같은 날 예약할 수 있는 메이트</p>
          <ul className="mt-1">
            {mates.map((m) => (
              <li key={m.slug}>
                <Link href={`${m.hall && m.product ? `/products/${m.product}` : `/providers/${m.slug}`}?day=${r.event_day}`} className="row border-t border-border py-3" data-testid="similar-mate">
                  <Thumb src={m.cover} service={m.service} size={56} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold!">{m.name}</span><span className="block truncate text-[16px]">{[m.regions.slice(0, 2).join(", "), m.hall?.price ?? (m.price === null ? "" : `${formatShort(m.price)}부터`)].filter(Boolean).join(" · ")}</span></span>
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : <p className="mt-3 text-[16px] break-keep">같은 날짜와 지역에 예약할 수 있는 다른 메이트가 아직 없습니다. 날짜나 지역을 바꿔 찾아보세요.</p>}
      <Link href={similarHref(r)} className="btn mt-3 w-full" data-testid="similar-more">{mates.length > 0 ? "이날 가능한 메이트 더 보기" : "다른 메이트 찾기"}</Link>
    </section>
  );
}
