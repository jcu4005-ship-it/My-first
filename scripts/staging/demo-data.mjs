#!/usr/bin/env node
/**
 * 시험용 DB에 체험 계정 3개(고객·메이트·관리자)와 예시 상품을 넣습니다. 운영 DB 주소면 시작하지 않습니다.
 *  - 비밀번호는 받지 않고 해시(DEMO_PASSWORD_HASH)만 받습니다. 공개 저장소의 실행 기록에 비밀번호가 남지 않습니다.
 *  - 이미 있는 계정과 상품은 그대로 둡니다(체험하던 내용을 지우지 않음).
 *  - 모든 이름에 "예시"를 적고, 후기와 조회 수는 만들지 않습니다. 사진은 SAMPLE 글자가 있는 그림입니다.
 */
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

import { need, STAGING_REF } from "./lib.mjs";

const url = need("STAGING_SUPABASE_URL");
const hash = need("DEMO_PASSWORD_HASH");
if (![`https://${STAGING_REF}.supabase.co`, "http://127.0.0.1:54321"].includes(url)) { console.error("::error::시험용 DB가 아닙니다. 중단합니다."); process.exit(1); }
if (!/^\$2[aby]\$1[0-4]\$[./A-Za-z0-9]{53}$/.test(hash)) { console.error("::error::DEMO_PASSWORD_HASH 형식이 올바르지 않습니다"); process.exit(1); }
const db = createClient(url, need("STAGING_SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
const ok = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };
const dayAfter = (n) => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);

/** 계정 만들기. 메일은 보내지 않는다(인증을 마친 상태로 만든다). login=false면 아무도 로그인할 수 없는 계정 */
async function account(key, nickname, login) {
  const email = `demo-${key}@example.com`;
  const found = ok(await db.from("profiles").select("id").eq("nickname", nickname).maybeSingle(), "회원 조회");
  if (found) { console.log(`이미 있음: ${key}`); return found.id; }
  const data = ok(await db.auth.admin.createUser({
    email, email_confirm: true, ...(login ? { password_hash: hash } : { password: `${randomUUID()}Aa1` }),
    user_metadata: { nickname, consents: { terms_version: "test", privacy_version: "test", age_14_plus: true, marketing: false } },
  }), "계정 만들기");
  console.log(`만듦: ${key}`);
  return data.user.id;
}

const TONES = [["#6b3a4f", "#d9b9a8"], ["#8c6a5c", "#f0e2d2"], ["#4d4a5f", "#c8b6bd"]];
const picture = (i) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${TONES[i % 3][0]}"/><stop offset="1" stop-color="${TONES[i % 3][1]}"/></linearGradient></defs><rect width="1200" height="900" fill="url(#g)"/><circle cx="${380 + 160 * (i % 3)}" cy="420" r="250" fill="#fff" opacity=".16"/><text x="600" y="480" font-family="sans-serif" font-size="84" letter-spacing="16" text-anchor="middle" fill="#fff" opacity=".85">SAMPLE</text></svg>`)).webp().toBuffer();

async function mate(id, m, n) {
  if (ok(await db.from("provider_profiles").select("user_id").eq("user_id", id).maybeSingle(), "메이트 조회")) return null;
  ok(await db.from("provider_profiles").insert({ user_id: id, category_slug: m.cat, display_name: m.name, headline: m.line, bio: "체험을 위한 예시 메이트입니다.", regions: ["서울"] }), "메이트");
  ok(await db.from("provider_business").insert({ user_id: id, business_type: "individual", business_number: String(9000000000 + n), legal_name: "예시상회", representative_name: "예시", business_address: "서울 예시구 1", business_region: "서울", business_item: "서비스업", document_path: `${id}/sample.pdf`, verified_by: id }), "사업자 정보");
  const made = [];
  for (const [i, p] of m.products.entries()) {
    const { id: product } = ok(await db.from("products").insert({ provider_id: id, category_slug: m.cat }).select("id").single(), "상품");
    const { id: version } = ok(await db.from("product_versions").insert({ product_id: product, version_no: 1, title: p.title, summary: p.summary, description: `체험을 위한 예시 상품입니다. ${p.summary}. 실제로 판매하는 상품이 아닙니다.`, event_type_slug: "wedding", regions: ["서울"], starting_price: p.price, inclusions: p.inc, service_duration: "3시간", cancellation_policy: "행사 7일 전까지 무료 취소 (예시)" }).select("id").single(), "상품 내용");
    for (const k of [0, 1, 2]) {
      const path = `${id}/sample-${i}-${k}.webp`;
      ok(await db.storage.from("product-photos").upload(path, await picture(n + i + k), { contentType: "image/webp", upsert: true }), "사진");
      ok(await db.from("product_version_photos").insert({ version_id: version, position: k, storage_path: path, alt: "예시 그림" }), "사진 기록");
    }
    if (m.cat === "wedding_hall") ok(await db.from("product_version_hall_info").insert({ version_id: version, region: "서울", district: "강남구", seats: 200, max_guests: 300, min_guarantee: 150, meal_type: "buffet", meal_price: 62000, rental_price: 3000000, interval_min: 90 }), "홀 정보");
    ok(await db.from("product_version_options").insert({ version_id: version, position: 0, name: "현장 리허설", extra_price: 50000 }), "옵션");
    ok(await db.from("product_versions").update({ status: "submitted", submitted_at: new Date().toISOString() }).eq("id", version), "심사 요청");
    if (p.waiting) continue; // 관리자가 직접 심사해 볼 상품
    ok(await db.from("product_versions").update({ status: "approved", reviewed_at: new Date().toISOString() }).eq("id", version), "승인");
    ok(await db.from("products").update({ published_version_id: version }).eq("id", product), "공개");
    ok(await db.from("product_availability").insert(Array.from({ length: 80 }, (_, d) => ({ product_id: product, day: dayAfter(d + 5), state: "open" }))), "날짜");
    made.push({ product_id: product, version_id: version, provider_id: id, product_title: p.title, starting_price: p.price });
  }
  return made;
}

const MATES = [
  { key: "mate", login: true, cat: "emcee", name: "예시 사회자", line: "차분하게 식을 이끕니다", products: [{ title: "[예시] 예식 사회", summary: "사전 미팅부터 당일 진행까지", price: 400000, inc: ["사전 미팅", "식순 정리", "당일 진행"] }, { title: "[예시] 사회와 리허설", summary: "전날 리허설까지 함께", price: 480000, inc: ["사전 미팅", "전날 리허설"], waiting: true }] },
  { key: "photo", cat: "photographer", name: "예시 사진작가", line: "자연스러운 빛으로 담습니다", products: [{ title: "[예시] 본식 사진 촬영", summary: "대기실부터 폐회까지 촬영", price: 900000, inc: ["보정본 300장", "원본 전체"] }] },
  { key: "hall", cat: "wedding_hall", name: "예시 웨딩홀", line: "한 시간대에 한 팀만 진행합니다", products: [{ title: "[예시] 단독 홀 예식", summary: "단독 층을 쓰는 홀", price: 1000000, inc: ["단독 홀 90분", "신부 대기실"] }] },
  { key: "catering", cat: "catering", name: "예시 케이터링", line: "계절 재료로 차립니다", products: [{ title: "[예시] 가든 뷔페 50인", summary: "차림부터 정리까지", price: 2500000, inc: ["샐러드", "구운 채소", "디저트"] }] },
  { key: "flower", cat: "florist", name: "예시 플로리스트", line: "들꽃처럼 묶습니다", products: [{ title: "[예시] 부케와 부토니에", summary: "계절 꽃으로 만든 부케", price: 320000, inc: ["부케", "부토니에"] }] },
  { key: "makeup", cat: "makeup", name: "예시 메이크업", line: "피부 결을 살립니다", products: [{ title: "[예시] 본식 메이크업", summary: "신부 본식 메이크업", price: 450000, inc: ["본식 메이크업"] }] },
];

const customer = await account("customer", "예시고객", true);
const admin = await account("admin", "예시관리자", true);
ok(await db.from("user_roles").upsert({ user_id: admin, role: "admin" }, { onConflict: "user_id,role" }), "관리자 역할");
for (const [n, m] of MATES.entries()) {
  const made = await mate(await account(m.key, `예시${m.key}`, m.login), m, n);
  if (!made) continue;
  const book = (x, day, status) => db.from("product_reservations").insert({ ...x, customer_id: customer, event_day: dayAfter(day), status, responded_at: status === "requested" ? null : new Date().toISOString(), customer_note: "체험용 예시 예약입니다." });
  if (m.key === "mate") {
    ok(await book(made[0], 30, "requested"), "답변을 기다리는 예약");
    ok(await book(made[0], 45, "accepted"), "확정 예약");
    ok(await db.from("product_inquiries").insert({ product_id: made[0].product_id, provider_id: made[0].provider_id, customer_id: customer, product_title: made[0].product_title, question: "야외 예식도 진행하시나요?" }), "문의");
  }
  if (m.key === "photo") ok(await book(made[0], 45, "accepted"), "확정 예약");
}
console.log("체험 계정과 예시 상품 준비 완료 (비밀번호는 출력하지 않음)");
