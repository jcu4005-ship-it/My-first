import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AppBar } from "@/components/layout/app-bar";
import { MatePage } from "@/components/mate/mate-page";
import { NextSteps } from "@/components/mate/next-steps";
import { Rating } from "@/components/media/rating";
import { Go } from "@/components/ui/go";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatMonthDay, formatShort } from "@/lib/format";
import { byMonth, nextSteps, replyText, score } from "@/lib/products/performance";
import { viewSummary } from "@/lib/products/views";
import { getMyProductDays, getMyProductViews, getMyProducts } from "@/lib/products/queries";
import { getMyPayments, getProviderReservations, getProviderReviews } from "@/lib/products/reservations";
import { addDays, kstToday } from "@/lib/products/schedule";
import { getMyProviderProfile } from "@/lib/providers/queries";

export const metadata: Metadata = { title: "성과" };
export const instant = false;

const won = (n: number) => (n === 0 ? "0원" : formatShort(n)); // 금액이 없으면 "무료"가 아니라 0원

/** 메이트의 성과: 요청이 확정으로 얼마나 이어졌는지, 어떤 상품이 일을 가져오는지. 실제 예약 기록만 쓴다 */
export default async function PerformancePage() {
  const member = await requireActiveMember("/provider/performance");
  if (!(await getMyProviderProfile(member.id))) redirect("/provider/apply");
  const [rows, payments, allReviews, products, viewRows] = await Promise.all([getProviderReservations(), getMyPayments(), getProviderReviews(), getMyProducts(), getMyProductViews()]);
  const live = products.filter((p) => p.is_public), today = kstToday();
  const open = await Promise.all(live.map((p) => getMyProductDays(p.product_id, today)));
  const tips = nextSteps(live.map((p, i) => ({ product_id: p.product_id, title: p.published_title ?? "", is_public: true, openDays: open[i].filter((d) => d.state === "open").length })), rows, allReviews.filter((r) => !r.is_hidden && !r.provider_reply).length).slice(0, 4);
  const reviews = allReviews.filter((r) => !r.is_hidden);
  const all = score(rows, payments, reviews);
  const months = byMonth(rows, payments);
  const top = Math.max(1, ...months.map((m) => m.amount));
  const steps = [["받은 요청", all.requests], ["확정된 예약", all.confirmed], ["받은 후기", all.reviews]] as const;
  const perProduct = products.map((p) => ({ p, s: score(rows.filter((r) => r.product_id === p.product_id), payments, reviews.filter((r) => r.product_title === p.published_title)) })).sort((a, b) => b.s.amount - a.s.amount || b.s.requests - a.s.requests);

  const week = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const seen = products.flatMap((p) => { const v = viewSummary(viewRows, p.product_id, week); return v ? [{ p, v }] : []; }).sort((a, b) => b.v.month_total - a.v.month_total);

  return (
    <MatePage testId="provider-performance" className="px-5" wide>
      <AppBar back="/provider" title="성과" />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start lg:gap-x-16">
      <div>
      {tips.length > 0 && <div className="pb-9"><NextSteps tips={tips} /></div>}
      {all.requests === 0 ? (
        <section className="border-t border-foreground py-7">
          <p className="text-[20px] font-semibold! break-keep">아직 받은 예약 요청이 없습니다</p>
          <p className="m-body mt-2 break-keep text-muted-foreground">요청이 들어오면 확정된 비율, 답변 시간, 상품별 금액을 여기에서 볼 수 있습니다.</p>
          <Link href="/provider/schedule" className="btn btn-1 m-btn mt-5">예약 받을 날짜 열기</Link>
        </section>
      ) : (
        <>
          <section className="border-t border-foreground pt-5" aria-label="전체">
            <p className="m-body text-muted-foreground">지금까지 확정된 금액</p>
            <p className="m-num">{won(all.amount)}</p>
            <p className="m-note mt-1">지난 예약도 포함합니다. 입금액은 아닙니다.</p>
            <ol className="funnel mt-6" aria-label="요청에서 후기까지">
              {steps.map(([label, n]) => <li key={label}><span className="text-muted-foreground">{label}</span><strong>{n}건</strong><span aria-hidden className="funnel-bar"><i style={{ width: `${(n / Math.max(1, all.requests)) * 100}%` }} /></span></li>)}
            </ol>
            <dl className="ledger mt-6">
              <div><dt>결과가 나온 요청 가운데 확정</dt><dd>{all.rate === null ? "아직 없음" : `${all.rate}%`}</dd></div>
              <div><dt>보통 답하는 데 걸린 시간</dt><dd>{all.replyHours === null ? "아직 없음" : replyText(all.replyHours)}</dd></div>
              <div><dt>답이나 결제를 기다리는 예약</dt><dd>{all.waiting}건</dd></div>
              <div><dt>거절, 취소</dt><dd>{all.declined}건, {all.cancelled}건</dd></div>
              {all.expired > 0 && <div><dt>답변 없이 마감</dt><dd>{all.expired}건</dd></div>}
              <div><dt>후기 평균</dt><dd>{all.avg === null ? "아직 없음" : `${all.avg}점`}</dd></div>
            </dl>
          </section>

          {months.length > 0 && (
            <section className="m-sec" data-testid="performance-months">
              <h2>행사 달별 확정 금액</h2>
              <table className="bars mt-3"><thead className="sr-only"><tr><th>달</th><th>금액</th><th>건수</th></tr></thead>
                <tbody>{months.map((m) => <tr key={m.month}><th scope="row">{Number(m.month.slice(5))}월<span className="block text-[14px] font-normal text-muted-foreground">{m.month.slice(0, 4)}</span></th><td className="bars-cell"><span aria-hidden className="bars-track"><i style={{ width: `${(m.amount / top) * 100}%` }} /></span></td><td className="text-right tabular-nums">{won(m.amount)}<span className="block text-[14px] text-muted-foreground">{m.count}건</span></td></tr>)}</tbody>
              </table>
            </section>
          )}
        </>
      )}

      </div>
      <div>
      {reviews.length > 0 && (
        <section className="m-sec lg:mt-0! lg:border-foreground! lg:pt-5!" data-testid="performance-reviews">
          <h2>고객 반응</h2>
          <ul className="mt-3">{reviews.slice(0, 3).map((r) => <li key={r.review_id} className="border-t border-border py-4"><p className="flex items-center justify-between gap-3"><Rating value={r.rating} /><span className="truncate text-[14px] text-muted-foreground">{r.product_title}</span></p><p className="m-body mt-2 line-clamp-3 whitespace-pre-line">{r.body}</p></li>)}</ul>
          <Link href="/provider/reviews" className="row border-y border-border">후기 모두 보기<Go /></Link>
        </section>
      )}
      {perProduct.length > 0 && (
        <section className={reviews.length > 0 ? "m-sec" : "m-sec lg:mt-0! lg:border-foreground! lg:pt-5!"} data-testid="performance-products">
          <h2>상품별 성과</h2>
          <ul className="mt-3">
            {perProduct.map(({ p, s }) => (
              <li key={p.product_id} className="border-t border-border">
                <Link href={`/provider/products/${p.product_id}`} className="row py-4" data-testid="performance-product">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3"><span className="truncate text-[18px] font-semibold!">{p.published_title || p.open_title || "(제목 없음)"}</span><span className="shrink-0 text-[18px] font-semibold! tabular-nums">{won(s.amount)}</span></span>
                    <span className="mt-1 block text-[16px] text-muted-foreground">요청 {s.requests}건, 확정 {s.confirmed}건{s.rate !== null && ` (${s.rate}%)`}{s.avg !== null && `, 후기 ${s.avg}점`}</span>
                  </span><Go />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="m-sec" data-testid="performance-views">
        <h2>상품 조회 수</h2>
        {seen.length === 0 ? <p className="m-body mt-3 text-muted-foreground" data-testid="views-empty">아직 집계된 데이터가 없습니다.</p> : (
          <ul className="mt-3">
            {seen.map(({ p, v }) => (
              <li key={p.product_id} className="border-t border-border" data-testid="product-views">
                <details>
                  <summary className="row py-4"><span className="min-w-0 flex-1"><span className="block truncate text-[18px] font-semibold!">{p.published_title || p.open_title || "(제목 없음)"}</span><span className="mt-1 block text-[16px] text-muted-foreground">최근 7일 {v.week_total}회, 30일 {v.month_total}회</span></span><Go /></summary>
                  <table className="mb-4 w-full text-[16px]"><caption className="sr-only">날짜별 조회 수</caption><tbody>{v.week.map((d) => <tr key={d.day} className="border-t border-border"><th scope="row" className="py-2 text-left font-normal">{d.day === today ? "오늘" : formatMonthDay(d.day)}</th><td className="py-2 text-right tabular-nums">{d.views}회</td></tr>)}</tbody></table>
                </details>
              </li>
            ))}
          </ul>
        )}
        <p className="m-note mt-3 break-keep text-muted-foreground">같은 브라우저는 하루에 한 번만 셉니다. 나와 팀원, 운영팀, 검색 로봇이 본 것은 빼고, 누가 봤는지는 저장하지 않습니다.</p>
      </section>
      <p className="m-note mt-8 border-l-[3px] border-[var(--brand)] pl-3" data-testid="performance-note">저장 수와 들어온 경로는 아직 모으지 않습니다. 그래서 숫자를 적지 않았습니다.</p>
      </div>
      </div>
    </MatePage>
  );
}
