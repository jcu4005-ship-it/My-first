import { Check } from "lucide-react";

/** 예약이 어디까지 왔는지: 요청 → 확정 → 행사 */
export function Flow({ status, past }: { status: string; past: boolean }) {
  if (status !== "requested" && status !== "accepted") return null;
  const done = [true, status === "accepted", status === "accepted" && past];
  return (
    <ol className="flow" aria-label="예약 진행">
      {["예약 요청", "메이트 확정", "행사"].map((l, i) => <li key={l} data-done={done[i] || undefined}><span aria-hidden>{done[i] && <Check className="size-3.5" strokeWidth={3} />}</span>{l}{done[i] && <span className="sr-only static!"> 완료</span>}</li>)}
    </ol>
  );
}
