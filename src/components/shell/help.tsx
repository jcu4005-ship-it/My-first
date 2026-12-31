import { Go } from "@/components/ui/go";

/** 화면 설명은 한 문장만 보이고 나머지는 "도움말"을 눌러 본다 */
export function Help({ lead, children, className = "mb-5" }: { lead: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={`max-w-2xl text-sm text-muted-foreground ${className}`}>
      <p>{lead}</p>
      <details className="help"><summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-foreground">도움말<Go /></summary><div className="flex flex-col gap-1 pb-2">{children}</div></details>
    </div>
  );
}
