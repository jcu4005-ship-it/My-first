"use client";

import { SubmitButton } from "@/components/forms/submit-button";
import { useDirectFormAction } from "@/components/forms/use-form-action";

import { toggleFavoriteAction } from "./actions";

export function FavoriteButton({ slug, saved }: { slug: string; saved: boolean }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(toggleFavoriteAction);
  return (
    <form action={action} onSubmit={onSubmit} className="mt-3 flex items-center gap-3" data-testid="favorite-form">
      <input type="hidden" name="slug" value={slug} />
      <SubmitButton pending={pending} label={saved ? "저장 취소하기" : "저장하기"} variant="outline" aria-pressed={saved} data-testid="favorite-button" data-saved={saved ? "1" : "0"} />
      {state.message && <span className="text-xs text-muted-foreground" role="status">{state.message}</span>}
    </form>
  );
}
