import Link from "next/link";
import { ChevronRight } from "lucide-react";

export function SectionHead({ title, href, more = "더보기", srMore }: { title: string; href?: string; more?: string; srMore?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2>{title}</h2>
      {href && <Link href={href} aria-label={srMore} className="inline-flex min-h-11 shrink-0 items-center gap-0.5 text-[14px] text-muted-foreground hover:text-foreground">{more}<ChevronRight aria-hidden className="size-4" /></Link>}
    </div>
  );
}
