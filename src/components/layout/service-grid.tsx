"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

export type ServiceTile = { slug: string; name: string; href: string; photo: { src: string; at?: string } | null };
const FIRST = 8; // 9칸 가운데 마지막 칸은 "전체 보기"

/** 행사 홈의 사진 직군 3열. 사진과 이름 전체가 눌린다. 사진이 없는 직군은 연한 바탕에 이름만 둔다 */
export function ServiceGrid({ services }: { services: ServiceTile[] }) {
  const [open, setOpen] = useState(false);
  const rest = services.length > FIRST + 1 && !open ? services.length - FIRST : 0;
  return (
    <ul className="tiles" data-testid="home-categories">
      {services.map((s, i) => (
        <li key={s.slug} className={rest && i >= FIRST ? "max-lg:hidden" : undefined}>
          <Link href={s.href} className="tile" data-testid="event-service" data-slug={s.slug}>
            {s.photo
              ? <><span className="tile-box"><Image src={s.photo.src} alt="" fill sizes="(min-width: 1024px) 180px, 33vw" priority={i < FIRST} unoptimized={/^https?:/.test(s.photo.src)} className="object-cover" style={{ objectPosition: s.photo.at }} /></span>{s.name}</>
              : <span className="tile-box tile-name">{s.name}</span>}
          </Link>
        </li>
      ))}
      {rest > 0 && <li className="lg:hidden"><button type="button" className="tile" onClick={() => setOpen(true)} data-testid="services-more"><span className="tile-box tile-all">+{rest}</span>전체 보기</button></li>}
    </ul>
  );
}
