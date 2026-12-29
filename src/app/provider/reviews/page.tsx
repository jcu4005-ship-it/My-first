import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/format";
import { getProviderReviews } from "@/lib/products/reservations";

import { replyReviewAction } from "./actions";

export const metadata: Metadata = { title: "받은 후기" };
export const instant = false;

export default async function ProviderReviewsPage() {
  await requireActiveMember("/provider/reviews");
  const items = await getProviderReviews();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-reviews-page">
        <Link href="/provider" className="text-sm text-muted-foreground">← 전문가 홈</Link>
        <h1 className="mt-4 font-display text-3xl font-medium sm:text-4xl">받은 후기</h1>
        {items.length === 0 ? (
          <div className="mt-8 border border-dashed p-8 text-center" data-testid="provider-reviews-empty">
            <p className="font-semibold">아직 받은 후기가 없어요</p>
            <p className="mt-2 text-sm text-muted-foreground">확정된 예약의 행사일이 지나면 고객이 후기를 남길 수 있어요.</p>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-3">
            {items.map((r) => (
              <li key={r.review_id} className="border p-4" data-testid="provider-review" data-hidden={r.is_hidden}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{r.product_title}</span>
                  <span className="text-sm">별점 {r.rating}점 {r.is_hidden && <StatusPill tone="muted">운영팀이 숨김</StatusPill>}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{r.author} · {formatDateTime(r.created_at)}</p>
                <p className="mt-3 whitespace-pre-line text-sm">{r.body}</p>
                {r.provider_reply ? (
                  <p className="mt-3 border-l-2 pl-3 text-sm text-muted-foreground" data-testid="provider-review-reply">내 답글: {r.provider_reply}</p>
                ) : !r.is_hidden ? (
                  <ActionForm action={replyReviewAction} hidden={{ id: r.review_id }} label="답글 달기" note={{ name: "reply", placeholder: "답글 (2자 이상)" }} testId="review-reply-form" className="mt-3" />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
