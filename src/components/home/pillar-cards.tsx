import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { PILLARS } from "@/config/pillars";
import { creatorPhoto } from "@/lib/hosting/avatar";
import type { HostDetail } from "@/lib/meetups/queries";

const TAGLINE: Record<string, string> = {
  knowledge: "지식을 일상에 더하는 원",
  creators: "창작자의 세계를 가까이",
  experts: "현장에서 다듬어진 노하우",
};

/**
 * 홈의 3분류 카드 (모바일: 세로로 쌓은 가로형 사진 카드, 넓은 화면: 3열).
 * 사진은 그 분류의 크리에이터 실제 사진만 씁니다. 없으면 네이비 바탕 위 큰 글자.
 */
export function PillarCards({ people }: { people: HostDetail[] }) {
  return (
    <nav aria-label="분야" className="grid gap-3 sm:grid-cols-3" data-testid="pillar-cards">
      {PILLARS.map((p) => {
        const host = people.find((h) => h.primary_pillar === p.slug && creatorPhoto(h));
        const photo = host ? creatorPhoto(host) : null;
        return (
          <Link
            key={p.slug}
            href={`/meetups?pillar=${p.slug}`}
            data-testid="pillar-card"
            className="group relative block aspect-[16/7] overflow-hidden bg-navy-2 text-white sm:aspect-[4/5]"
          >
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" className="absolute inset-0 size-full object-cover object-[50%_20%]" loading="lazy" />
            ) : (
              <span aria-hidden className="absolute -right-2 -bottom-6 font-display text-[7rem] leading-none font-bold text-white/10">{p.label.slice(0, 1)}</span>
            )}
            <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#101d38]/90 via-[#101d38]/35 to-transparent" />
            <span className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-3">
              <span className="min-w-0">
                <span className="block font-display text-[26px] leading-tight font-bold tracking-[-0.01em]">{p.label}</span>
                <span className="mt-0.5 block text-[14px] text-white/90">{TAGLINE[p.slug]}</span>
              </span>
              <ArrowRight aria-hidden className="size-5 shrink-0 transition-transform group-hover:translate-x-0.5" strokeWidth={1.6} />
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
