import Image from "next/image";
import Link from "next/link";

import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { categoryIcon, mood } from "@/config/mood";
import { getCategoryTree } from "@/lib/categories/queries";
import { EMPTY_TREE, groupCategories } from "@/lib/categories/tree";

/* 첫 화면: 어떤 행사인지부터 고른다. 고르면 그 행사 홈(/events/..)으로 가고, 그 뒤로는 그 행사에 필요한 메이트만 보인다. */
export const instant = false;

const box = "flex h-[116px] flex-col items-center justify-center rounded-2xl text-[15px] font-medium lg:h-[136px] lg:text-[17px]";

export default async function Home() {
  const tree = await getCategoryTree().catch(() => EMPTY_TREE);
  const events = groupCategories(tree.events, ["open", "coming_soon"]);
  return (
    <Blue className="relative [&_footer]:mt-0">
      <SiteHeader overlay="light" />
      <main className="flex-1 overflow-x-clip">
        <section className="relative flex min-h-[calc(100svh-66px)] flex-col overflow-hidden bg-[#f3ddd6] lg:min-h-svh" aria-label="행사 고르기" data-testid="home-events">
          <div className="absolute top-0 right-0 h-[350px] w-full [mask-image:linear-gradient(#000_70%,transparent)] lg:h-full lg:w-3/5 lg:[mask-image:none]">
            <Image src={mood("arch")} alt="" fill priority sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover object-right-top" />
            <span aria-hidden className="absolute inset-0 bg-linear-to-r from-[#f3ddd6]/80 to-[#f3ddd6]/0 to-50% lg:from-[#f3ddd6]" />
          </div>
          <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 pt-20 pb-8 lg:px-6 lg:pt-24 lg:pb-14">
            <h1 className="text-[30px]! leading-[1.35]! lg:text-[46px]!" data-testid="home-title">오늘,<br />어떤 행사를<br />준비하시나요?</h1>
            {events.length > 0 ? (
              <ul className="mt-7 grid max-w-xl grid-cols-2 gap-1.5 lg:mt-9 lg:max-w-3xl lg:grid-cols-3 lg:gap-2">
                {events.map((t) => { const Icon = categoryIcon(t.icon); return (
                  <li key={t.slug} data-testid="home-event" data-slug={t.slug} data-status={t.status}>
                    {t.status === "open"
                      ? <Link href={`/events/${t.slug}`} className={`${box} gap-3 bg-[#fcf4f1] hover:bg-white`}><Icon aria-hidden className="size-7" strokeWidth={1.4} />{t.name}</Link>
                      : <div className={`${box} gap-1.5 bg-[#fcf4f1]/60 text-[#5a4d47]`}><Icon aria-hidden className="size-7" strokeWidth={1.4} /><span className="text-center break-keep">{t.name}</span><span className="text-[13px] font-normal">준비 중</span></div>}
                  </li>
                ); })}
              </ul>
            ) : <p className="mt-7 max-w-xs text-[15px] leading-[1.7]">행사 목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>}
          </div>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
