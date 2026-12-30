import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { mood } from "@/config/mood";
import { getCategoryTree } from "@/lib/categories/queries";
import { EMPTY_TREE, groupCategories } from "@/lib/categories/tree";

/* 첫 화면: 어떤 행사인지부터 고른다. 고르면 그 행사 홈(/events/..)으로 가고, 그 뒤로는 그 행사에 필요한 메이트만 보인다. */
export const instant = false;

const row = "flex min-h-[46px] items-center justify-between gap-4 text-[17px] lg:min-h-[60px] lg:text-[20px]";

export default async function Home() {
  const tree = await getCategoryTree().catch(() => EMPTY_TREE);
  const events = groupCategories(tree.events, ["open", "coming_soon"]);
  return (
    <Blue className="look relative [&_footer]:mt-0">
      <SiteHeader overlay />
      <main className="flex-1 overflow-x-clip">
        <section className="relative flex min-h-[calc(100svh-66px)] flex-col lg:min-h-svh" aria-label="행사 고르기" data-testid="home-events">
          <div className="absolute inset-0 overflow-hidden lg:top-16 lg:right-1/2">
            <Image src={mood("table")} alt="" fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="drift object-cover object-[50%_40%]" />
            <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1f1813]/85 via-[#1f1813]/55 via-45% to-transparent to-80% lg:hidden" />
          </div>
          <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-end px-6 pt-20 pb-5 text-white lg:justify-center lg:pt-24 lg:pb-14 lg:pl-[calc(50%+4rem)] lg:text-foreground">
            <h1 className="text-[30px]! leading-[1.45]! lg:text-[44px]!" data-testid="home-title">어떤 행사를<br />준비하시나요</h1>
            {events.length > 0 ? (
              <ul className="mt-5 lg:mt-10">
                {events.map((t) => (
                  <li key={t.slug} data-testid="home-event" data-slug={t.slug} data-status={t.status} className="border-t border-white/25 lg:border-border">
                    {t.status === "open"
                      ? <Link href={`/events/${t.slug}`} className={`${row} w5 group`}>{t.name}<ArrowRight aria-hidden className="size-5 transition-transform duration-500 group-hover:translate-x-1" strokeWidth={1.4} /></Link>
                      : <div className={`${row} text-[#d6cfc5] lg:text-muted-foreground`}>{t.name}<span className="text-[13px]">준비 중</span></div>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-6 text-[15px] leading-[1.7]">행사 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>}
          </div>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
