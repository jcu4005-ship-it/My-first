import { Check } from "lucide-react";

/** 예약이 어디까지 왔는지. 결제를 받는 환경: 요청 → 수락 → 결제 → 확정, 아니면: 요청 → 확정 → 행사 */
export function Flow({ status, past, pay }: { status: string; past: boolean; pay: boolean }) {
  if (status !== "requested" && status !== "awaiting_payment" && status !== "accepted") return null;
  const ok = status === "accepted";
  const steps: [string, boolean][] = pay || status === "awaiting_payment"
    ? [["예약 요청", true], ["메이트 수락", status !== "requested"], ["결제", ok], ["확정", ok]]
    : [["예약 요청", true], ["메이트 확정", ok], ["행사", ok && past]];
  return (
    <ol className="flow" data-n={steps.length} aria-label="예약 진행">
      {steps.map(([l, done]) => <li key={l} data-done={done || undefined}><span aria-hidden>{done && <Check className="size-3.5" strokeWidth={3} />}</span>{l}{done && <span className="sr-only static!"> 완료</span>}</li>)}
    </ol>
  );
}
