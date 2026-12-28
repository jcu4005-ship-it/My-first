"use client";

import { FormMessage } from "@/components/forms/field";
import { useDirectFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { handleDisputeAction } from "./actions";

export function HandleForm({ id, current }: { id: string; current: string }) {
  const [state, { action, onSubmit }, pending] = useDirectFormAction(handleDisputeAction);
  return (
    <form action={action} onSubmit={onSubmit} data-testid="dispute-handle-form" className="mt-3 flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <Input name="note" placeholder="처리 메모 (2자 이상, 양쪽에게 보여요)" aria-label="처리 메모" />
      <div className="flex flex-wrap gap-2">
        {current === "open" && <Button type="submit" name="status" value="in_review" variant="outline" size="sm" disabled={pending}>검토 중으로</Button>}
        <Button type="submit" name="status" value="resolved" size="sm" disabled={pending} data-testid="dispute-resolve">해결</Button>
        <Button type="submit" name="status" value="dismissed" variant="outline" size="sm" disabled={pending}>기각</Button>
      </div>
      <FormMessage message={state.message} tone={state.status === "success" ? "success" : "error"} />
    </form>
  );
}
