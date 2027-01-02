import Link from "next/link";

import { Cover } from "@/components/media/cover";
import { HeartButton } from "@/components/products/heart-button";
import { kindOf, type ServiceKind } from "@/config/service-kind";
import { formatShort } from "@/lib/format";
import { withTrip } from "@/lib/trip";
import type { MateCard } from "@/lib/products/mates";

const priceText = (m: MateCard) => m.hall?.price ?? (m.price == null ? null : m.consult ? `유료 상담 ${formatShort(m.price)}` : m.price === 0 ? formatShort(0) : `${formatShort(m.price)}부터`);

/** 목록의 짜임 (D-071): 장소와 차림은 넓은 사진, 결과물로 고르는 직군은 밀착 인화지처럼 두 줄, 사람을 보고 고르는 직군은 소개 문장이 먼저 */
export const listShape = (kind: ServiceKind | null): "wide" | "sheet" | "lines" => (kind === "look" || kind === "goods" ? "sheet" : kind === "voice" ? "lines" : "wide");

/** 메이트 목록. 한 칸 전체가 눌리고, 웨딩홀은 상세로 바로 간다 */
export function MateCards({ mates, category, region, day, saved, loginHref }: { mates: MateCard[]; category?: string; region?: string; day?: string; /** 내가 저장한 상품 */ saved: Set<string>; /** 로그인 전이면 하트가 보낼 곳 */ loginHref?: string }) {
  const shape = listShape(category ? kindOf(category) : null);
  return (
    <ul className={`mates mates-${shape}`} data-testid="providers-list">
      {mates.map((m, i) => {
        const place = region ?? m.regions.slice(0, 2).join(", ");
        const photo = <span className="mate-photo-box"><Cover src={m.cover} alt={m.cover ? `${m.name} 대표 사진` : ""} service={m.service} sizes={shape === "lines" ? "120px" : shape === "sheet" ? "(min-width: 1024px) 280px, 50vw" : "(min-width: 1024px) 560px, 100vw"} priority={i < 2} /></span>;
        return (
          <li key={m.slug} className="relative" data-bare={m.cover ? undefined : true}>
            <Link href={withTrip(m.hall && m.product ? `/products/${m.product}` : `/providers/${m.slug}`, { day, region })} className="card" data-testid="provider-card" data-name={m.name}>
              {photo}
              <span className="mate-text">
                {shape === "lines" && m.line && <span className="mate-line">{m.line}</span>}
                <span className="mate-name">{m.name}</span>
                <span className="mate-sub">{m.hall?.line || [place, m.title].filter(Boolean).join(", ")}</span>
                {priceText(m) && <span className="mate-price">{priceText(m)}</span>}
              </span>
            </Link>
            {m.product && <HeartButton key={`${m.product}|${saved.has(m.product)}`} product={m.product} name={m.name} saved={saved.has(m.product)} loginHref={loginHref} plain={!m.cover} className="mate-heart" />}
          </li>
        );
      })}
    </ul>
  );
}
