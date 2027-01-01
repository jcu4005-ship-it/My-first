import type { NextRequest } from "next/server";
import { cookies } from "next/headers";

import { getCurrentUser } from "@/lib/auth/session";
import { addSeen, isBot } from "@/lib/products/views";
import { kstToday } from "@/lib/products/schedule";
import { createSupabaseServiceClient, serviceClientAvailable } from "@/lib/supabase/admin";

const COOKIE = "seen_today";
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/**
 * 상품 조회 1회. 상품 화면에 2초 이상 머문 브라우저가 부른다.
 * 저장하는 것은 상품별 하루 숫자뿐이다. 같은 브라우저인지는 그 브라우저의 쿠키(오늘 본 상품 목록, 하루 뒤 사라짐)로만 확인한다.
 */
export async function POST(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || isBot(request.headers.get("user-agent")) || !serviceClientAvailable()) return done();
  const slug = await request.text().catch(() => "");
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return done();
  const jar = await cookies(), seen = addSeen(jar.get(COOKIE)?.value, slug, kstToday());
  if (!seen) return done(); // 오늘 이미 셌다
  const user = await getCurrentUser();
  const { data, error } = await createSupabaseServiceClient().rpc("record_product_view", { p_slug: slug, p_viewer: user?.id ?? null });
  if (error) console.error("product view failed", error.code);
  if (data) jar.set(COOKIE, seen, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/view", maxAge: 86_400 });
  return done();
}
