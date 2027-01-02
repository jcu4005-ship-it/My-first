import Link from "next/link";

import { Go } from "@/components/ui/go";

/** 관리자 목록의 한 건: 1줄 이름과 상태, 2줄 나머지. 누르면 상세 화면으로 (D-064). PC에서는 칸을 맞춘 표처럼 한 줄에 놓인다 (D-071) */
export function LineRow({ href, name, face, status, sub, ...data }: { href: string; /** 앞의 둥근 그림 */ face?: React.ReactNode; name: string; status?: React.ReactNode; sub: (string | null | undefined | false)[]; [k: `data-${string}`]: string | undefined }) {
  return (
    <li>
      <Link href={href} className="line-row" {...data}>
        {face}
        <span className="line-body">
          <span className="line-main"><span className="item-name min-w-0 truncate">{name}</span><span className="flex shrink-0 items-center gap-1.5 text-sm">{status}</span></span>
          <span className="line-sub">{sub.filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}</span>
        </span>
        <Go />
      </Link>
    </li>
  );
}
