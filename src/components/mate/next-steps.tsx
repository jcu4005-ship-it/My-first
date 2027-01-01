import Link from "next/link";

import { Go } from "@/components/ui/go";
import type { Tip } from "@/lib/products/performance";

/** 내 기록으로 알 수 있는 다음 할 일 (D-072) */
export function NextSteps({ tips, title = "다음에 할 일" }: { tips: Tip[]; title?: string }) {
  if (tips.length === 0) return null;
  return (
    <section data-testid="next-steps">
      <h2 className="m-h2">{title}</h2>
      <ul className="mt-3 border-t border-foreground">
        {tips.map((t) => (
          <li key={t.key} className="border-b border-border">
            <Link href={t.href} className="row py-4" data-testid="next-step" data-key={t.key.split("-")[0]}>
              <span className="min-w-0 flex-1"><span className="block text-[18px] leading-[1.45] font-semibold! break-keep">{t.title}</span><span className="m-body mt-0.5 block break-keep text-muted-foreground">{t.why}</span><span className="sr-only">{t.cta}</span></span><Go />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
