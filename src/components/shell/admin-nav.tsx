"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck, LayoutDashboard, Flag, Mail, MessageCircle, PackageCheck, Receipt, Scale, ScrollText, Settings, Shapes, SlidersHorizontal, Star, UserCheck, Users, type LucideIcon } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import type { Hue } from "@/config/service-icons";
import { cn } from "@/lib/utils";

export type AdminNavGroup = { title: string; items: { href: string; label: string }[] };

const ICON: Record<string, LucideIcon> = { "/admin": LayoutDashboard, "/admin/launch": Settings, "/admin/categories": Shapes, "/admin/providers": UserCheck, "/admin/products": PackageCheck, "/admin/product-reviews": Star, "/admin/plans": SlidersHorizontal, "/admin/reservations": CalendarCheck, "/admin/disputes": Scale, "/admin/payments": Receipt, "/admin/members": Users, "/admin/support": MessageCircle, "/admin/audit": ScrollText, "/admin/emails": Mail, "/admin/inquiries": Flag };
const HUE: Record<string, Hue> = { "운영 현황": "lilac", "심사와 예약": "rose", 거래: "sage", "회원과 문의": "sky", 기록: "butter" };
const NavIcon = ({ href, className }: { href: string; className: string }) => { const Icon = ICON[href] ?? LayoutDashboard; return <Icon aria-hidden className={className} strokeWidth={1.7} />; };

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

/** 관리자 메뉴: PC는 왼쪽 세로 메뉴(업무별 묶음), 휴대폰은 "메뉴" 버튼을 누르면 아래에서 올라오는 목록 */
export function AdminNav({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname() ?? "/admin";
  const current = groups.flatMap((g) => g.items).find((i) => isActive(pathname, i.href));
  return (
    <>
      <nav aria-label="관리자 메뉴" data-testid="admin-nav" className="hidden w-52 shrink-0 lg:block">
        <div className="sticky top-0 flex max-h-dvh flex-col gap-4 overflow-y-auto border-r border-[var(--rule)] py-7 pr-3">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="mb-1 px-3 text-[14px] text-muted-foreground">{g.title}</p>
              <ul className="flex flex-col">
                {g.items.map((i) => {
                  const active = isActive(pathname, i.href);
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex min-h-10 items-center gap-2.5 rounded-xl px-3 text-[16px]",
                          active ? "bg-[var(--brand)] font-bold text-white" : "hover:bg-[var(--brand-soft)]",
                        )}
                      >
                        <NavIcon href={i.href} className="size-5" />{i.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
      <nav aria-label="관리자 메뉴 (모바일)" className="mt-4 lg:hidden" data-testid="admin-nav-mobile">
        <Sheet label={`메뉴: ${current?.label ?? "관리자"}`} title="관리자 메뉴" testId="admin-menu">
          {groups.map((g) => (
            <section key={g.title} className="pb-5" aria-label={g.title}>
              <h3 className="text-[14px]! text-muted-foreground">{g.title}</h3>
              <div className="icon-menu mt-2">{g.items.map((i) => { const on = isActive(pathname, i.href); return <Link key={i.href} href={i.href} data-hue={HUE[g.title] ?? "rose"} aria-current={on ? "page" : undefined}><span aria-hidden className="bub"><NavIcon href={i.href} className="size-6" /></span>{i.label}</Link>; })}</div>
            </section>
          ))}
        </Sheet>
      </nav>
    </>
  );
}
