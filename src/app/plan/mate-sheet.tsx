"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { BadgeCheck, Check } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { Portfolio } from "@/components/providers/portfolio";
import { Button } from "@/components/ui/button";
import { Go } from "@/components/ui/go";
import { isHall } from "@/lib/products/hall-quote";
import { formatPrice } from "@/lib/format";
import { HallQuote, HallQuoteProvider } from "@/components/products/hall-quote";
import { HallTerms } from "@/components/products/hall-terms";
import type { PlanCandidate } from "@/lib/plans/compose";
import type { MateInfo } from "@/lib/products/mate-info";
import { publicImageUrl } from "@/lib/storage/images";

const seen = new Map<string, MateInfo>(); // 한 번 연 메이트는 다시 부르지 않는다

/** 메이트를 고르다가 여는 소개·포트폴리오. 구성 화면은 뒤에 그대로 있고, 휴대폰의 뒤로 가기로도 닫힌다 */
export function MateSheet({ c, picked, onPick, onClose }: { c: PlanCandidate; picked: boolean; onPick: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [info, setInfo] = useState<MateInfo | "error" | null>(seen.get(c.slug) ?? null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (seen.has(c.slug)) return;
    const stop = new AbortController();
    fetch(`/api/mate?product=${encodeURIComponent(c.slug)}`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: MateInfo) => { seen.set(c.slug, d); setInfo(d); })
      .catch(() => { if (!stop.signal.aborted) setInfo("error"); });
    return () => stop.abort();
  }, [c.slug, tries]);

  const close = useCallback(() => {
    onClose();
    if (window.history.state?.mateSheet) window.history.back();
  }, [onClose]);

  useEffect(() => {
    const dialog = ref.current!;
    const before = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden"; // 뒤 화면이 함께 밀리지 않게
    if (!window.history.state?.mateSheet) window.history.pushState({ ...window.history.state, mateSheet: true }, "");
    window.addEventListener("popstate", onClose);
    return () => { window.removeEventListener("popstate", onClose); document.body.style.overflow = before; dialog.close(); };
  }, [onClose]);

  const d = info === "error" ? null : info;
  return (
    <dialog ref={ref} aria-labelledby="mate-sheet-name" data-testid="mate-sheet" onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => e.target === e.currentTarget && close()}
      className="soft-in m-0 mt-auto h-[94dvh] max-h-none w-full max-w-none overflow-hidden bg-background p-0 text-foreground backdrop:bg-[#1f1813]/55 lg:mt-0 lg:ml-auto lg:h-dvh lg:w-[520px]">
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="mate-sheet-body">
          <div className="relative h-[44dvh] max-h-[420px] min-h-[220px] overflow-hidden rounded-[20px] bg-muted">
            <Cover src={publicImageUrl("product-photos", c.cover_path)} alt={`${c.provider_name} 대표 사진`} service={c.covers[0]} sizes="(min-width: 1024px) 520px, 100vw" />
          </div>
          <div className="px-6 pt-5 pb-10">
            <h2 id="mate-sheet-name" className="flex items-center gap-2 text-[26px]! break-keep">{c.provider_name}<BadgeCheck role="img" aria-label="사업자 확인 완료" className="size-5 shrink-0 fill-[#2f6fd0] text-white" /></h2>
            {d ? (
              <div className="soft-in">
                <p className="mt-1 text-[14px] text-muted-foreground">{[d.category, d.regions.join(", "), `진행한 예약 ${d.trust.completed}건`, d.trust.avg != null && `후기 ${d.trust.avg} (${d.trust.review_count})`].filter(Boolean).join(" · ")}</p>
                {d.headline && <p className="mt-4 text-[18px] leading-[1.7] break-keep">{d.headline}</p>}
                {d.bio && <p className="mt-2 text-[16px] leading-[1.8] whitespace-pre-line text-muted-foreground">{d.bio}</p>}
                {d.styles.length > 0 && <p className="mt-2 text-[14px] text-muted-foreground">스타일 {d.styles.join(", ")}</p>}

                <section className="mt-9" data-testid="mate-sheet-portfolio">
                  <h3 className="serif text-[20px]!">포트폴리오</h3>
                  {d.photos.length + d.videos.length + d.links.length > 0 ? <Portfolio name={d.name} videos={d.videos} photos={d.photos} links={d.links} /> : <p className="mt-2 text-[16px] text-muted-foreground">아직 올린 작업 사진이 없습니다.</p>}
                </section>

                <section className="mt-9" data-testid="mate-sheet-product">
                  <h3 className="serif text-[20px]!">이 구성에 담기는 상품</h3>
                  <p className="mt-3 flex items-baseline justify-between gap-4 text-[16px]"><span className="break-keep">{c.title}</span><span className="shrink-0 tabular-nums">{isHall(c) && "계약금 "}{formatPrice(c.starting_price)}</span></p>
                  {c.team.length > 0 && <p className="mt-1 text-[14px] text-muted-foreground">함께하는 메이트 {c.team.join(", ")}</p>}
                  <p className="mt-2 text-[16px] leading-[1.8] whitespace-pre-line text-muted-foreground">{d.product.description || d.product.summary}</p>
                  {d.product.duration && <p className="mt-2 text-[16px]">진행 시간 {d.product.duration}</p>}
                  {d.product.hallTerms && <><HallQuoteProvider info={d.product.hallInfo}><HallQuote /></HallQuoteProvider><HallTerms terms={d.product.hallTerms} mealType={d.product.hallInfo?.meal_type} /></>}
                  {d.product.inclusions.length > 0 && <ul className="mt-3 flex flex-col gap-1.5 text-[16px]">{d.product.inclusions.map((x, i) => <li key={i} className="flex items-start gap-2"><Check aria-hidden className="mt-1 size-4 shrink-0" strokeWidth={1.4} />{x}</li>)}</ul>}
                </section>

                {d.career && <section className="mt-9"><h3 className="serif text-[20px]!">경력</h3><p className="mt-3 text-[16px] leading-[1.8] whitespace-pre-line">{d.career}</p></section>}
                {d.reviews.length > 0 && (
                  <section className="mt-9" data-testid="mate-sheet-reviews">
                    <h3 className="serif text-[20px]!">후기</h3>
                    <ul className="mt-2">{d.reviews.map((r, i) => <li key={i} className="border-t border-border py-3 text-[16px] leading-[1.7] first:border-t-0"><p className="text-[14px] text-muted-foreground">{r.rating}점 · {r.author}</p><p className="whitespace-pre-line">{r.body}</p></li>)}</ul>
                  </section>
                )}
                <Link href={`/products/${c.slug}`} target="_blank" className="row mt-6 border-y border-border">취소 정책과 후기 전체 보기<span className="sr-only"> (새 창)</span><Go /></Link>
              </div>
            ) : info === "error" ? (
              <div className="mt-4 text-[16px]" role="alert"><p>소개를 불러오지 못했습니다.</p><button type="button" onClick={() => { setInfo(null); setTries(tries + 1); }} className="btn mt-3 block!">다시 불러오기</button></div>
            ) : <p className="mt-4 text-[16px] text-muted-foreground" role="status">소개를 불러오는 중입니다.</p>}
          </div>
        </div>
        <div className="flex items-center gap-3 border-t border-border px-6 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <p className="serif min-w-0 flex-1 truncate text-[20px]">{isHall(c) && <span className="font-sans text-[14px]">계약금 </span>}{formatPrice(c.starting_price)}</p>
          {picked
            ? <p className="flex min-h-13 items-center gap-1.5 px-2 text-[16px]" data-testid="mate-sheet-picked"><Check aria-hidden className="size-4" strokeWidth={2.2} />선택됨</p>
            : <Button type="button" className="w-auto" onClick={() => { onPick(); close(); }} data-testid="mate-sheet-pick">이 메이트로 바꾸기</Button>}
        </div>
      </div>
      <button type="button" onClick={close} className="btn absolute top-3 right-3" data-testid="mate-sheet-close">닫기</button>
    </dialog>
  );
}
