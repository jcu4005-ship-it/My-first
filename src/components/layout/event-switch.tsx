import Link from "next/link";

/** 지금 보고 있는 행사 + 첫 화면(행사 고르기)으로 가는 길 */
export function EventSwitch({ name, className = "" }: { name: string; className?: string }) {
  return (
    <p className={`mb-3 flex items-center gap-3 text-[16px] ${className}`} data-testid="event-switch">
      <span className="font-semibold">{name}</span>
      <Link href="/" className="btn px-3!">행사 바꾸기</Link>
    </p>
  );
}
