import Link from "next/link";

import { ScenePhoto } from "@/components/layout/scene-photo";
import { Go } from "@/components/ui/go";
import type { Scene } from "@/config/mood";

/** 행사 홈 맨 위: 큰 사진과 제목, 그 아래 직군 목록. 직군을 누르면 그 직군의 메이트 목록으로 바로 간다 */
export function ServiceList({ scene, services, title, eventName, children }: { scene: Scene; services: { slug: string; name: string; href: string }[]; title: React.ReactNode; eventName: string; children?: React.ReactNode }) {
  return (
    <section className="lg:grid lg:min-h-svh lg:grid-cols-2 lg:pt-16" data-testid="home-categories" aria-label={`${eventName}에 필요한 직군`}>
      <div className="relative h-[46svh] min-h-[300px] overflow-hidden bg-[#3a322b] text-white lg:h-auto" data-testid="scene">
        <ScenePhoto scene={scene} drift />
        <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1f1813]/75 to-transparent to-60%" />
        <span aria-hidden className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-[#1f1813]/70 to-transparent lg:hidden" />
        <div className="absolute inset-x-6 bottom-5 lg:inset-x-10 lg:bottom-10">{title}</div>
      </div>
      <div className="px-6 pt-4 pb-2 lg:flex lg:flex-col lg:justify-center lg:px-16">
        <ul className="grid grid-cols-2 gap-x-6 lg:gap-x-12">
          {services.map((s) => <li key={s.slug} className="border-b border-border"><Link href={s.href} className="row min-h-[48px]! text-[16px] lg:text-[18px]" data-testid="event-service" data-slug={s.slug}>{s.name}<Go /></Link></li>)}
        </ul>
        {children}
      </div>
    </section>
  );
}
