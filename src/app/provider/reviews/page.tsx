import type { Metadata } from "next";

import { ActionForm } from "@/components/forms/action-form";
import { StatusPill } from "@/components/forms/controls";
import { MatePage } from "@/components/mate/mate-page";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { Rating } from "@/components/media/rating";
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
    <MatePage testId="provider-reviews-page" className="px-5 pt-[11px]">
        <h1>받은 후기</h1>
        {items.length === 0 ? (
          <div className="mt-5"><EmptyPhoto testId="provider-reviews-empty" photo="vase" at="50% 30%" title="아직 받은 후기가 없습니다">
            <p className="mt-2 text-sm text-muted-foreground">확정된 예약의 행사일이 지나면 고객이 후기를 남길 수 있습니다.</p></EmptyPhoto>
          </div>
        ) : (
          <ul className="mt-8 flex flex-col gap-3">
            {items.map((r) => (
              <li key={r.review_id} className="border-t border-border pt-6 pb-4" data-testid="provider-review" data-hidden={r.is_hidden}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2>{r.product_title}</h2>
                  <span className="text-sm"><Rating value={r.rating} /> {r.is_hidden && <StatusPill tone="muted">운영팀이 숨김</StatusPill>}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{r.author} · {formatDateTime(r.created_at)}</p>
                <p className="mt-3 whitespace-pre-line text-sm">{r.body}</p>
                {r.provider_reply ? (
                  <p className="mt-3 border-l-2 pl-3 text-sm text-muted-foreground" data-testid="provider-review-reply">내 답글: {r.provider_reply}</p>
                ) : !r.is_hidden ? (
                  <ActionForm action={replyReviewAction} hidden={{ id: r.review_id }} label="답글 등록하기" note={{ name: "reply", placeholder: "답글 (2자 이상)" }} testId="review-reply-form" className="mt-3" />
                ) : null}
              </li>
            ))}
          </ul>
        )}
    </MatePage>
  );
}
