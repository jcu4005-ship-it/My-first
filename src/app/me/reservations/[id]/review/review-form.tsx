"use client";

import { Star } from "lucide-react";

import { FormMessage } from "@/components/forms/field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { writeReviewAction } from "./actions";

export function ReviewForm({ id }: { id: string }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(writeReviewAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="review-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="id" value={id} />
      <fieldset>
        <legend className="text-sm font-semibold">별점</legend>
        <div className="stars mt-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} data-testid="review-rating" data-rating={n}>
              <input type="radio" name="rating" value={n} required className="sr-only" aria-label={`${n}점`} />
              <Star aria-hidden className="size-11" strokeWidth={1.2} />
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="review-body" className="text-sm font-semibold">후기 (10자 이상)</label>
        <textarea id="review-body" name="body" rows={6} minLength={10} maxLength={1000} required className="mt-2 w-full border border-border bg-card p-3 text-sm" placeholder="진행은 어땠는지, 다음 고객에게 도움이 될 내용을 적어 주세요" />
      </div>
      <p className="text-xs text-muted-foreground">후기는 작성 후 수정하거나 삭제할 수 없습니다. 상품 페이지에는 이름의 첫 글자만 보입니다.</p>
      <div>
        <SubmitButton pending={pending} label="후기 등록하기" data-testid="review-submit" />
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}
