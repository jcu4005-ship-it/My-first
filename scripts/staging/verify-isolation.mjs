#!/usr/bin/env node
/**
 * 미리보기가 운영과 분리되었는지 확인합니다. 읽기만 하며, 값 대신 이름과 판정만 출력합니다.
 * WHEN=before 배포 전: Vercel Preview 환경변수 / WHEN=after 배포 뒤: 로그인 설정, 저장소, 실제 배포된 화면
 */
import { api, need, STAGING_REF } from "./lib.mjs";

const q = `slug=${encodeURIComponent(need("VERCEL_TEAM_SLUG"))}`, V = "https://api.vercel.com", project = need("VERCEL_PROJECT");
const stagingUrl = `https://${STAGING_REF}.supabase.co`;
let bad = 0;
const check = (label, pass, note = "") => { console.log(`${pass ? "통과" : "실패"}  ${label}${note ? `  (${note})` : ""}`); if (!pass) bad++; };

if (process.env.PROJECT_REF !== STAGING_REF) { console.error("::error::대상이 시험용 DB가 아닙니다"); process.exit(1); }

const envs = (await api(`${V}/v10/projects/${project}/env?${q}`, { token: need("VERCEL_TOKEN") }))?.envs ?? [];
const preview = envs.filter((e) => (e.target ?? []).includes("preview"));
console.log("[미리보기에 들어 있는 환경변수: 이름과 범위만]");
for (const e of preview) console.log(`  ${e.key}  (${e.target.join(",")}${e.gitBranch ? `, 브랜치 ${e.gitBranch}` : ""}${e.type === "sensitive" ? ", 값 숨김" : ""})`);
const urls = preview.filter((e) => e.key === "NEXT_PUBLIC_SUPABASE_URL");
if (process.env.WHEN === "before") console.log(`지금 미리보기의 DB 주소: ${urls.length ? urls.map((e) => (e.value === stagingUrl ? "시험용" : e.value?.startsWith("https://") ? "시험용이 아님" : "값을 읽을 수 없음")).join(", ") : "없음"} (바로 다음 단계에서 시험용으로 다시 넣습니다)`);
else {
  check("미리보기의 DB 주소가 모두 시험용", urls.length > 0 && urls.every((e) => e.value === stagingUrl), `${urls.length}개`);
  check("운영과 미리보기에 함께 쓰는 DB 값이 없음", !preview.some((e) => /SUPABASE/.test(e.key) && e.target.includes("production")));
}
check("미리보기에 운영 승인 값이 없음", !preview.some((e) => e.key === "ALLOW_PRODUCTION_DEPLOY"));
check("미리보기에 메일 발송 키가 없음", !preview.some((e) => ["EMAIL_API_KEY", "NOTIFY_SECRET"].includes(e.key)));
check("미리보기에 결제 비밀키가 없음", !preview.some((e) => e.key === "TOSS_SECRET_KEY"));

if (process.env.WHEN === "after") {
  const app = need("STAGING_APP_URL"), secret = need("STAGING_SUPABASE_SECRET_KEY");
  const auth = await api(`https://api.supabase.com/v1/projects/${STAGING_REF}/config/auth`, { token: need("SUPABASE_ACCESS_TOKEN") });
  check("로그인 사이트 주소 = 미리보기 주소", auth.site_url === app);
  check("로그인 뒤 돌아오는 주소가 미리보기뿐", auth.uri_allow_list === `${app}/**`);
  check("시험용 DB에 외부 메일 발송 서버가 연결되지 않음", !auth.smtp_host);
  const res = await fetch(`${stagingUrl}/storage/v1/bucket`, { headers: { apikey: secret, ...(secret.startsWith("sb_") ? {} : { Authorization: `Bearer ${secret}` }) } });
  check("서버 비밀키가 시험용 DB의 것이고 저장소가 응답", res.ok, `HTTP ${res.status}`);
  const head = { "x-vercel-protection-bypass": need("VERCEL_AUTOMATION_BYPASS_SECRET") }, refs = new Set();
  const collect = (t) => { for (const m of t.matchAll(/([a-z0-9-]+)\.(?:storage\.)?supabase\.(?:co|in)/gi)) refs.add(m[1].toLowerCase()); };
  const scripts = new Set();
  for (const path of ["/", "/login", "/signup", "/events/wedding", "/products", "/providers"]) {
    const r = await fetch(app + path, { headers: head }), html = await r.text();
    check(`화면 열림 ${path}`, r.ok, `HTTP ${r.status}`); collect(html);
    for (const m of html.matchAll(/\/_next\/static\/[^"'\\ ]+\.js/g)) scripts.add(m[0]);
  }
  for (const s of scripts) collect(await (await fetch(app + s, { headers: head })).text());
  check("배포된 화면과 코드 속 DB 주소가 시험용뿐", refs.size > 0 && [...refs].every((r) => r === STAGING_REF), `코드 ${scripts.size}개 검사, 찾은 DB ${refs.size}곳`);
}
if (bad) { console.error(`::error::분리 확인 ${bad}건 실패`); process.exit(1); }
console.log("운영과 분리 확인 완료");
