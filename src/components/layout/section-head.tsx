import Link from "next/link";

/** 묶음 제목 + (있으면) 전체 보기 버튼 */
export function SectionHead({ title, href, more = "" }: { title: string; href?: string; more?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2>{title}</h2>
      {href && <Link href={href} className="btn px-3!">{more}</Link>}
    </div>
  );
}
