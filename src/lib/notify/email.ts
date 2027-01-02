/**
 * 알림 메일 발송. 대기줄에서 가져온 것을 보내고 결과를 적는다.
 * - 설정(키, 보내는 주소)이 없으면 아무 일도 하지 않는다. DB의 스위치가 꺼져 있으면 가져올 것이 없다.
 * - 같은 메일을 다시 보낼 때는 같은 번호를 함께 보내, 발송 업체가 중복을 걸러 내게 한다.
 * - 오류 기록에는 주소나 업체의 답 전체를 남기지 않는다.
 */
import { createHash } from "node:crypto";

import { composeEmail } from "./email-text";

export type EmailConfig = { dailyCap?: number; apiKey: string; from: string; testTo?: string; site: string; service: string };
export type Claimed = { email_id: number; kind: string; link: string | null; address: string; attempt: number };
export type Outcome = { result: "sent" | "retry" | "failed" | "skipped" | "quota" | "release"; providerId?: string; error?: string };
export type Queue = {
  claim: (limit: number, dailyCap: number) => Promise<Claimed[]>;
  finish: (id: number, o: Outcome) => Promise<void>;
};

const ENDPOINT = "https://api.resend.com/emails";
/** 알림이 하루에 쓸 수 있는 몫. 가입 확인 메일과 한도를 나눠 쓸 수 있으므로 무료 구간(하루 100통)의 절반만 쓴다. 다시 보낸 것도 센다 */
export const DAILY_CAP = 50;
const BATCH = 20;

export function emailConfig(env: { EMAIL_API_KEY?: string; EMAIL_FROM?: string; EMAIL_TEST_TO?: string; EMAIL_DAILY_CAP?: number; NEXT_PUBLIC_SITE_URL?: string }, service: string): EmailConfig | null {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM || !env.NEXT_PUBLIC_SITE_URL) return null;
  return { dailyCap: env.EMAIL_DAILY_CAP, apiKey: env.EMAIL_API_KEY, from: env.EMAIL_FROM, testTo: env.EMAIL_TEST_TO, site: env.NEXT_PUBLIC_SITE_URL, service };
}

export async function sendOne(c: EmailConfig, m: Claimed, fetchImpl: typeof fetch = fetch): Promise<Outcome> {
  if (c.testTo && m.address.toLowerCase() !== c.testTo.toLowerCase()) return { result: "skipped", error: "test_only" };
  // 주소가 바뀌면 다른 메일로 본다 (같은 번호에 다른 내용을 보내면 업체가 거절한다)
  const key = `notification-email-${m.email_id}-${createHash("sha256").update(m.address.toLowerCase()).digest("hex").slice(0, 12)}`;
  const mail = composeEmail(m.kind, m.link, c.site, c.service);
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({ from: c.from, to: [m.address], ...mail }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { result: "sent", providerId: ((await res.json().catch(() => ({}))) as { id?: string }).id };
    const name = ((await res.json().catch(() => ({}))) as { name?: string }).name ?? "";
    // 같은 번호의 메일이 이미 나갔다는 답 (그 사이 문구만 바뀐 경우)
    if (res.status === 409 && name === "invalid_idempotent_request") return { result: "sent" };
    if (res.status === 429 && name.endsWith("_quota_exceeded")) return { result: "quota", error: name };
    // 주소나 내용이 잘못된 것은 다시 보내도 같다. 나머지(한도, 키, 장애)는 나중에 다시
    return { result: [400, 413, 422].includes(res.status) ? "failed" : "retry", error: `http_${res.status}` };
  } catch (e) {
    return { result: "retry", error: e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network" };
  }
}

/** 한 번 돌 때 최대 20통. 하나가 실패해도 나머지는 계속 보낸다. 업체의 하루 한도를 넘었으면 나머지는 보내 보지 않고 돌려놓는다 */
export async function drainEmails(c: EmailConfig, q: Queue, fetchImpl: typeof fetch = fetch) {
  const count = { sent: 0, retry: 0, failed: 0, skipped: 0, quota: 0, release: 0 };
  let stop = false;
  for (const m of await q.claim(BATCH, c.dailyCap ?? DAILY_CAP)) {
    const o: Outcome = stop ? { result: "release" } : await sendOne(c, m, fetchImpl);
    stop ||= o.result === "quota";
    await q.finish(m.email_id, o);
    count[o.result]++;
  }
  return count;
}
