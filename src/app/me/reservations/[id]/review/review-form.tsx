"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { writeReviewAction } from "./actions";

export function ReviewForm({ id }: { id: string }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(writeReviewAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="review-form" className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="id" value={id} />
      <fieldset>
        <legend className="text-sm font-semibold">별점</legend>
        <div className="mt-2 flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer border px-4 py-2 text-sm has-[:checked]:border-foreground has-[:checked]:bg-notice" data-testid="review-rating" data-rating={n}>
              <input type="radio" name="rating" value={n} required className="sr-only" />
              {n}점
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="review-body" className="text-sm font-semibold">후기 (10자 이상)</label>
        <textarea id="review-body" name="body" rows={6} minLength={10} maxLength={1000} required className="mt-2 w-full border border-border bg-card p-3 text-sm" placeholder="진행은 어땠는지, 다음 고객에게 도움이 될 내용을 적어 주세요" />
      </div>
      <p className="text-xs text-muted-foreground">후기는 작성 후 수정하거나 삭제할 수 없어요. 상품 페이지에는 이름의 첫 글자만 보여요.</p>
      <div>
        <Button type="submit" disabled={pending} data-testid="review-submit">{pending ? "등록 중…" : "후기 등록"}</Button>
        <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
      </div>
    </form>
  );
}
