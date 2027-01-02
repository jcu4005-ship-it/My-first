import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { TripLink } from "@/components/layout/trip-memory";

export type EventTile = { slug: string; name: string; includes: string; open: boolean; photo: { src: string; at?: string } | null };

/** 첫 화면의 행사 고르기: 사진 위에 이름을 얹는다 (D-065). 열린 행사는 크게 보이고 카드 전체가 눌린다. 준비 중인 행사는 표시만 한다 */
export function EventGrid({ events }: { events: EventTile[] }) {
  return (
    <ul className="events" data-testid="home-events">
      {events.map((e, i) => {
        const inside = (
          <span className="event-face">
            {e.photo && <Image src={e.photo.src} alt="" fill sizes={e.open ? "(min-width: 1024px) 1100px, 100vw" : "(min-width: 1024px) 370px, 50vw"} priority={i < 6} unoptimized={/^https?:/.test(e.photo.src)} className="object-cover" style={{ objectPosition: e.photo.at }} />}
            <span aria-hidden className="photo-veil" />
            {!e.open && <span className="soon">준비 중</span>}
            <span className="event-name"><span><b>{e.name}</b>{e.includes && <span>{e.includes}</span>}</span>{e.open && <ChevronRight aria-hidden className="size-7 shrink-0" strokeWidth={1.6} />}</span>
          </span>
        );
        return <li key={e.slug} data-testid="home-event" data-slug={e.slug} data-status={e.open ? "open" : "coming_soon"}>{e.open ? e.slug === "wedding" ? <TripLink href="/events/wedding" className="card block">{inside}</TripLink> : <Link href={`/events/${e.slug}`} className="card block">{inside}</Link> : inside}</li>;
      })}
    </ul>
  );
}
