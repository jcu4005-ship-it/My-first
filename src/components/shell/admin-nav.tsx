"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

export type AdminNavGroup = { title: string; items: { href: string; label: string }[] };

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

/** 관리자 메뉴: PC는 왼쪽 세로 메뉴(업무별 묶음), 휴대폰은 위에서 옆으로 넘기는 메뉴 */
export function AdminNav({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname() ?? "/admin";
  return (
    <>
      <nav aria-label="관리자 메뉴" data-testid="admin-nav" className="hidden w-52 shrink-0 lg:block">
        <div className="sticky top-6 flex flex-col gap-6 pt-8">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="cap mb-2 px-3 text-[11px] tracking-[0.14em] text-muted-foreground">{g.title}</p>
              <ul className="flex flex-col">
                {g.items.map((i) => {
                  const active = isActive(pathname, i.href);
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "block border-l-2 px-3 py-1.5 text-sm transition-colors",
                          active ? "border-brand font-bold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {i.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
      <nav aria-label="관리자 메뉴 (모바일)" className="-mx-4 mt-4 overflow-x-auto border-b px-4 lg:hidden" data-testid="admin-nav-mobile">
        <ul className="flex gap-1 text-sm whitespace-nowrap">
          {groups.flatMap((g) => g.items).map((i) => {
            const active = isActive(pathname, i.href);
            return (
              <li key={i.href}>
                <Link
                  href={i.href}
                  aria-current={active ? "page" : undefined}
                  className={cn("block px-3 py-3", active ? "border-b-2 border-brand font-bold text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {i.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
