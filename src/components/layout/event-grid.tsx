import Image from "next/image";
import Link from "next/link";

export type EventTile = { slug: string; name: string; includes: string; open: boolean; photo: { src: string; at?: string } | null };

/** 첫 화면의 행사 고르기: 사진 2열. 열린 행사는 사진과 이름 전체가 눌리고, 준비 중인 행사는 흐린 사진에 표시만 한다 */
export function EventGrid({ events }: { events: EventTile[] }) {
  return (
    <ul className="events" data-testid="home-events">
      {events.map((e, i) => {
        const inside = (
          <>
            <span className="tile-box">
              {e.photo && <Image src={e.photo.src} alt="" fill sizes="(min-width: 1024px) 370px, 50vw" priority={i < 6} unoptimized={/^https?:/.test(e.photo.src)} className="object-cover" style={{ objectPosition: e.photo.at }} />}
              {!e.open && <span className="soon">준비 중</span>}
            </span>
            {e.name}
            {e.includes && <span className="block text-[14px] font-normal text-[#5a5752]">{e.includes}</span>}
          </>
        );
        return <li key={e.slug} data-testid="home-event" data-slug={e.slug} data-status={e.open ? "open" : "coming_soon"}>{e.open ? <Link href={`/events/${e.slug}`} className="tile">{inside}</Link> : <div className="tile cursor-default!" data-off>{inside}</div>}</li>;
      })}
    </ul>
  );
}
