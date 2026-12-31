import Image from "next/image";
import Link from "next/link";

export type ServiceTile = { slug: string; name: string; href: string; photo: { src: string; at?: string } | null };

/** 행사 홈의 사진 직군 4열. 직군이 한 화면에 모두 보인다. 사진과 이름 전체가 눌리고, 사진이 없는 직군은 연한 바탕에 이름만 둔다 */
export function ServiceGrid({ services }: { services: ServiceTile[] }) {
  return (
    <ul className="tiles" data-testid="home-categories">
      {services.map((s, i) => (
        <li key={s.slug}>
          <Link href={s.href} className="tile" data-testid="event-service" data-slug={s.slug}>
            {s.photo
              ? <><span className="tile-box"><Image src={s.photo.src} alt="" fill sizes="(min-width: 1024px) 180px, 25vw" priority={i < 9} unoptimized={/^https?:/.test(s.photo.src)} className="object-cover" style={{ objectPosition: s.photo.at }} /></span>{s.name}</>
              : <span className="tile-box tile-name">{s.name}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
