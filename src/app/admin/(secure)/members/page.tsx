import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Help } from "@/components/shell/help";
import { Dot } from "@/components/layout/dot";
import { LineHead } from "@/components/shell/line-head";
import { LineRow } from "@/components/shell/line-row";
import { StatusPill } from "@/components/forms/controls";
import { requireAdmin } from "@/lib/auth/guards";
import { formatYmd } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { MEMBER_STATUS_LABEL, MEMBER_STATUS_TONE, roleNames, type AdminMember } from "./labels";

const SIZE = 50;

export const metadata: Metadata = { title: "회원 관리" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

export default async function Page({ searchParams }: PageProps<"/admin/members">) {
  await requireAdmin("/admin/members");
  const { q, page: at } = (await searchParams) as { q?: string; page?: string };
  const page = Math.max(1, Math.min(1000, Number(at) || 1));
  const search = typeof q === "string" ? q.slice(0, 100) : "";
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_members", { p_search: search || null, p_limit: SIZE + 1, p_offset: (page - 1) * SIZE });
  const found = (data ?? []) as AdminMember[], rows = found.slice(0, SIZE); // 한 명 더 읽어 다음 쪽이 있는지 안다
  const to = (n: number) => `/admin/members?${new URLSearchParams([...(search ? [["q", search]] : []), ...(n > 1 ? [["page", String(n)]] : [])])}`;

  return (
    <div>
      <h1 className="mb-6">회원 관리</h1>
      <form className="mb-6 flex gap-2" role="search">
        <Input name="q" defaultValue={search} placeholder="닉네임 또는 이메일" aria-label="회원 검색" className="max-w-xs" />
        <Button type="submit" variant="outline">검색</Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">회원 목록을 불러오지 못했습니다.</p>}
      <Help lead="회원을 누르면 이메일 확인과 역할 변경을 할 수 있습니다." className="mb-3">
        <p>이메일은 가려서 보입니다. 원문은 사유를 적어야 볼 수 있습니다.</p><p>목록 조회와 원문 열람은 모두 감사 기록에 남습니다.</p><p>검색은 전체 이메일로도 됩니다.</p>
      </Help>
      {!error && rows.length === 0 && <p className="text-sm text-muted-foreground" data-testid="empty-state">{search ? `"${search}"에 맞는 회원이 없습니다.` : "이 쪽에는 회원이 없습니다."}</p>}
      {rows.length > 0 && <LineHead name="닉네임" cols={["역할", "가입한 날"]} />}
      <ul className="line-list" data-testid="member-list">
        {rows.map((m) => (
          <LineRow key={m.id} href={`/admin/members/${m.id}`} name={m.nickname} face={<Dot name={m.nickname} />} data-testid="member-row" data-nickname={m.nickname}
            status={<StatusPill tone={MEMBER_STATUS_TONE[m.status]}>{MEMBER_STATUS_LABEL[m.status]}</StatusPill>} sub={[roleNames(m.roles), `${formatYmd(m.created_at)} 가입`]} />
        ))}
      </ul>
      {(page > 1 || found.length > SIZE) && (
        <nav aria-label="회원 목록 쪽 이동" className="mt-5 flex items-center gap-3">
          {page > 1 && <Link href={to(page - 1)} className="btn">이전 {SIZE}명</Link>}
          <span className="tabular-nums">{page}쪽</span>
          {found.length > SIZE && <Link href={to(page + 1)} className="btn" data-testid="members-next">다음 {SIZE}명</Link>}
        </nav>
      )}
    </div>
  );
}
