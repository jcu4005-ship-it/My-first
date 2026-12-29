import { NextResponse, type NextRequest } from "next/server";

import { checkAdminForAction } from "@/lib/auth/guards";
import { BUSINESS_DOC_BUCKET, BUSINESS_DOC_MIME_BY_EXT } from "@/lib/business/business-number";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * 사업자등록증 보기: 관리자(2단계 인증)만. 저장 위치는 DB 함수가 열람 기록을 남기며 돌려주고,
 * 파일은 서버가 대신 받아 전달한다 (파일 주소를 브라우저에 주지 않고, 캐시도 하지 않는다).
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/admin/providers/[id]/document">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not Found", { status: 404 });
  if (!(await checkAdminForAction())) return new NextResponse("Forbidden", { status: 403 });
  const supabase = await createSupabaseServerClient();
  const { data: path, error } = await supabase.rpc("admin_view_business_document", { p_id: id });
  if (error || typeof path !== "string") return new NextResponse("Not Found", { status: 404 });
  const { data: file, error: dlError } = await supabase.storage.from(BUSINESS_DOC_BUCKET).download(path);
  if (dlError || !file) return new NextResponse("Not Found", { status: 404 });
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const type = BUSINESS_DOC_MIME_BY_EXT[ext];
  if (!type) return new NextResponse("Unsupported", { status: 415 });
  return new NextResponse(file, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `inline; filename="business-document.${ext}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
