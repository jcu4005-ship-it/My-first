import { createHmac, timingSafeEqual } from "node:crypto";

export type EmailEvent = { type: "delivered" | "bounced" | "complained" | "suppressed"; providerId: string; address: string };
const MAX_AGE = 300; // 초. 오래된 소식을 다시 보내는 것을 막는다

/** 발송 서비스가 보낸 것이 맞는지 확인한다 (Svix 방식: 번호.시각.본문을 비밀값으로 서명) */
export function verifyEvent(h: { id: string | null; time: string | null; signature: string | null }, body: string, secret: string, now = Date.now()): boolean {
  if (!h.id || !h.time || !h.signature || !/^\d+$/.test(h.time) || Math.abs(now / 1000 - Number(h.time)) > MAX_AGE) return false;
  const want = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${h.id}.${h.time}.${body}`).digest();
  return h.signature.split(" ").some((s) => {
    const got = Buffer.from(s.startsWith("v1,") ? s.slice(3) : "", "base64");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

/** 쓸 소식만 고른다. 잠깐 받지 못한 것(편지함 가득 참 등)은 막지 않는다 */
export function readEvent(body: string): EmailEvent | null {
  try {
    const { type, data } = JSON.parse(body) as { type?: string; data?: { email_id?: string; to?: string[] | string; bounce?: { type?: string } } };
    const kind = /^email\.(delivered|bounced|complained|suppressed)$/.exec(type ?? "")?.[1] as EmailEvent["type"] | undefined;
    const address = Array.isArray(data?.to) ? data.to[0] : data?.to;
    if (!kind || !data?.email_id || !address) return null;
    if (kind === "bounced" && /^(transient|temporary|undetermined|soft)$/i.test(data.bounce?.type ?? "")) return null;
    return { type: kind, providerId: data.email_id, address };
  } catch {
    return null;
  }
}
