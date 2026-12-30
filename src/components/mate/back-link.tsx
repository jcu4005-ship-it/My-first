import Link from "next/link";

import { Chevron } from "./icons";

/** 안쪽 화면 맨 위의 돌아가기 */
export const BackLink = ({ href, label }: { href: string; label: string }) => <Link href={href} className="m-body -ml-[9px] inline-flex min-h-11 items-center text-muted-foreground"><Chevron to="prev" />{label}</Link>;
