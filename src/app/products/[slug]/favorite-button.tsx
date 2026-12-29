"use client";

import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";

import { toggleFavoriteAction } from "./actions";

export function FavoriteButton({ slug, saved }: { slug: string; saved: boolean }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(toggleFavoriteAction);
  return (
    <form action={action} onSubmit={onSubmit} className="mt-3 flex items-center gap-3" data-testid="favorite-form">
      <input type="hidden" name="slug" value={slug} />
      <Button type="submit" variant="outline" size="sm" disabled={pending} aria-pressed={saved} data-testid="favorite-button" data-saved={saved ? "1" : "0"}>
        {saved ? "관심 상품 해제" : "관심 상품 저장"}
      </Button>
      {state.message && <span className="text-xs text-muted-foreground" role="status">{state.message}</span>}
    </form>
  );
}
