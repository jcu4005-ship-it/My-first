import Link from "next/link";

import { Go } from "@/components/ui/go";

/** 관리자 목록의 한 건: 1줄 이름과 상태, 2줄 나머지. 누르면 상세 화면으로 (D-064) */
export function LineRow({ href, name, face, status, sub, ...data }: { href: string; /** 앞의 둥근 그림 */ face?: React.ReactNode; name: string; status?: React.ReactNode; sub: (string | null | undefined | false)[]; [k: `data-${string}`]: string | undefined }) {
  return (
    <li>
      <Link href={href} className="line-row" {...data}>
        {face}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2"><span className="item-name min-w-0 truncate">{name}</span><span className="flex shrink-0 items-center gap-1.5 text-sm">{status}</span></span>
          <span className="block truncate text-sm text-muted-foreground">{sub.filter(Boolean).join(", ")}</span>
        </span>
        <Go />
      </Link>
    </li>
  );
}
