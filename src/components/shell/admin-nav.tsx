"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { PickRow } from "@/components/ui/pick-row";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export type AdminNavGroup = { title: string; items: { href: string; label: string }[] };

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
        <div className="sticky top-6 flex flex-col max-h-[calc(100dvh-1.5rem)] gap-5 overflow-y-auto pt-6 pb-6">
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
                          "flex min-h-11 items-center border-l-[3px] px-3 text-[16px]",
                          active ? "border-foreground bg-muted font-bold" : "border-transparent hover:bg-muted",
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
      <nav aria-label="관리자 메뉴 (모바일)" className="mt-4 lg:hidden" data-testid="admin-nav-mobile">
        <Sheet label={`메뉴: ${current?.label ?? "관리자"}`} title="관리자 메뉴" testId="admin-menu">
          {groups.map((g) => (
            <section key={g.title} className="pb-5" aria-label={g.title}>
              <h3 className="text-[14px]! text-muted-foreground">{g.title}</h3>
              <ul>{g.items.map((i) => <li key={i.href}><PickRow href={i.href} on={isActive(pathname, i.href)}>{i.label}</PickRow></li>)}</ul>
            </section>
          ))}
        </Sheet>
      </nav>
    </>
  );
}
