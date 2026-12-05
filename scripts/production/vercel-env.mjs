#!/usr/bin/env node
/**
 * 운영 Vercel(Production) 환경에 운영 Supabase 키를 연결합니다.
 *  - 기본은 미리보기(APPLY!=yes): 무엇을 넣을지·이미 있는지만 출력하고 아무것도 바꾸지 않습니다.
 *  - APPLY=yes: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY / NEXT_PUBLIC_APP_ENV(=production) 를 Production 에만 설정
 *  - REDEPLOY=yes: main 을 Production 으로 다시 배포하고 READY 까지 기다림 (배포 후 /api/health 확인은 워크플로가 함)
 *  - OPEN_SITE=yes: Production 의 SITE_MODE(coming_soon)를 지워 본 사이트를 엽니다 (미리보기에서는 "→ 삭제"만 표시, APPLY=yes 일 때 실제 삭제). 재배포해야 화면에 반영됩니다.
 * 키 값은 어디에도 출력하지 않습니다. 기존 SITE_MODE(coming_soon) 등 다른 운영 값은 건드리지 않습니다.
 */
import { api, need, sleep } from "../staging/lib.mjs";

const sbToken = need("SUPABASE_ACCESS_TOKEN");
const ref = need("PROJECT_REF");
const vToken = need("VERCEL_TOKEN");
const project = need("VERCEL_PROJECT");
const team = need("VERCEL_TEAM_SLUG");
const apply = process.env.APPLY === "yes";
const redeploy = process.env.REDEPLOY === "yes";
const openSite = process.env.OPEN_SITE === "yes";
const q = `slug=${encodeURIComponent(team)}`;
const V = "https://api.vercel.com";
const SB = `https://api.supabase.com/v1/projects/${ref}`;

// 1) 운영 Supabase 키 조회 (값은 출력하지 않음)
let keys = await api(`${SB}/api-keys?reveal=true`, { token: sbToken });
let publishable = keys.find((k) => k.type === "publishable")?.api_key ?? keys.find((k) => k.name === "anon")?.api_key;
let secret = keys.find((k) => k.type === "secret" && k.api_key)?.api_key;
console.log(`Supabase 공개 키: ${publishable ? "있음" : "없음"} / 비밀 키: ${secret ? "있음" : "없음 (적용 시 새로 만듦)"}`);
if (!publishable) {
  console.error("::error::운영 Supabase 공개 키를 찾지 못했습니다");
  process.exit(1);
}
if (apply && !secret) {
  await api(`${SB}/api-keys`, { token: sbToken, method: "POST", body: { type: "secret", name: "vercel_production", description: "Vercel production server" } });
  keys = await api(`${SB}/api-keys?reveal=true`, { token: sbToken });
  secret = keys.find((k) => k.type === "secret" && k.api_key)?.api_key;
}
if (apply && !secret) {
  console.error("::error::운영 Supabase 비밀 키를 가져오지 못했습니다");
  process.exit(1);
}
if (publishable.startsWith("sb_secret_")) {
  console.error("::error::공개 키 자리에 비밀 키가 조회됐습니다. 중단합니다.");
  process.exit(1);
}
if (apply) console.log(`::add-mask::${secret}`);

// 2) 현재 Vercel Production 환경변수 상태
const desired = [
  { key: "NEXT_PUBLIC_SUPABASE_URL", value: `https://${ref}.supabase.co`, type: "plain" },
  { key: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", value: publishable, type: "plain" },
  { key: "SUPABASE_SECRET_KEY", value: secret, type: "sensitive" },
  // 운영 모드 표시 (비밀 아님). 없으면 사이트가 local 로 동작함
  { key: "NEXT_PUBLIC_APP_ENV", value: "production", type: "plain" },
];
const list = async () => (await api(`${V}/v10/projects/${project}/env?${q}`, { token: vToken }))?.envs ?? [];
let envs = await list();
const protectedKeys = ["NEXT_PUBLIC_SITE_URL", "SITE_MODE", "ALLOW_PRODUCTION_DEPLOY"];
console.log("\n[현재 Production 환경변수 — 이름과 범위만]");
for (const e of envs.filter((x) => (x.target ?? []).includes("production"))) {
  console.log(`  ${e.key}  (${(e.target ?? []).join(",")}${e.type === "sensitive" ? ", Sensitive" : ""})`);
}
for (const k of protectedKeys.filter((k) => !(openSite && k === "SITE_MODE"))) {
  if (!envs.some((e) => e.key === k && (e.target ?? []).includes("production"))) console.log(`::warning::${k} 가 Production 에 없습니다`);
}

let blocked = false;
const siteModeEnvs = envs.filter((e) => e.key === "SITE_MODE" && (e.target ?? []).includes("production"));
if (openSite) {
  console.log("\n[사이트 열기: SITE_MODE 삭제]");
  const mixed = siteModeEnvs.filter((e) => (e.target ?? []).length !== 1);
  if (mixed.length) {
    console.error(`::error::SITE_MODE 가 Production 외 범위와 함께 묶여 있습니다 (${mixed.map((e) => e.target.join(",")).join(" / ")}). 자동으로 고치지 않고 중단합니다.`);
    blocked = true;
  } else if (siteModeEnvs.length === 0) console.log("SITE_MODE 가 이미 없습니다 (본 사이트 상태)");
  else console.log(`→ 삭제  SITE_MODE  (Production만, ${siteModeEnvs.length}개)`);
}
console.log("\n[이번에 넣을 값]");
for (const d of desired) {
  const mine = envs.filter((e) => e.key === d.key && (e.target ?? []).includes("production"));
  const mixed = mine.filter((e) => (e.target ?? []).length !== 1);
  if (mixed.length) {
    console.error(`::error::${d.key} 가 Production 외 범위와 함께 묶여 있습니다 (${mixed.map((e) => e.target.join(",")).join(" / ")}). 자동으로 고치지 않고 중단합니다.`);
    blocked = true;
    continue;
  }
  console.log(`${mine.length ? "→ 교체" : "→ 추가"}  ${d.key}  (Production만${d.type === "sensitive" ? ", Sensitive" : ""})`);
}
if (blocked) process.exit(1);

if (!apply) {
  console.log("\n미리보기 끝: 실제로 변경하지 않았습니다 (apply=yes 로 다시 실행해야 변경)");
} else {
  for (const d of desired) {
    await api(`${V}/v10/projects/${project}/env?${q}&upsert=true`, {
      token: vToken,
      method: "POST",
      body: { key: d.key, value: d.value, type: d.type, target: ["production"] },
    });
    console.log(`설정 완료: ${d.key} (Production)`);
  }
  if (openSite) {
    for (const e of siteModeEnvs) {
      await api(`${V}/v9/projects/${project}/env/${e.id}?${q}`, { token: vToken, method: "DELETE" });
      console.log("삭제 완료: SITE_MODE (Production)");
    }
  }
  envs = await list();
  if (openSite && envs.some((e) => e.key === "SITE_MODE" && (e.target ?? []).includes("production"))) {
    console.error("::error::SITE_MODE 가 아직 Production 에 남아 있습니다");
    process.exit(1);
  }
  for (const d of desired) {
    const ok = envs.some((e) => e.key === d.key && (e.target ?? []).length === 1 && e.target[0] === "production");
    if (!ok) {
      console.error(`::error::${d.key} 가 Production 전용으로 확인되지 않습니다`);
      process.exit(1);
    }
  }
  console.log("\n확인 완료: 모든 값이 Production 에만 설정됨");
}

// 3) (선택) 운영 재배포
if (redeploy) {
  const proj = await api(`${V}/v9/projects/${project}?${q}`, { token: vToken });
  const repoId = proj?.link?.repoId;
  if (!repoId) {
    console.error("::error::Vercel 프로젝트에 GitHub 저장소가 연결되어 있지 않습니다");
    process.exit(1);
  }
  const dep = await api(`${V}/v13/deployments?${q}`, {
    token: vToken,
    method: "POST",
    body: { name: project, project, target: "production", gitSource: { type: "github", repoId, ref: "main" } },
  });
  console.log(`\n운영 배포 시작: ${dep.id}`);
  let state = dep.readyState;
  for (let i = 0; i < 90 && !["READY", "ERROR", "CANCELED"].includes(state); i++) {
    await sleep(10_000);
    state = (await api(`${V}/v13/deployments/${dep.id}?${q}`, { token: vToken })).readyState;
  }
  if (state !== "READY") {
    console.error(`::error::운영 배포 실패 (상태: ${state}). Vercel 대시보드 → Deployments 의 Build Logs 를 확인하세요.`);
    process.exit(1);
  }
  console.log("운영 배포 완료 (READY)");
}
