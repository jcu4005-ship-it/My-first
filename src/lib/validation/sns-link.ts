/** SNS 칸: 주소(https:// 없이도 OK)나 인스타그램 아이디(@id)를 적으면 저장 전에 주소 형태로 바꿉니다 */
export function normalizeSnsLink(raw: string): string {
  const v = raw.trim();
  if (!v || /^https:\/\//i.test(v)) return v;
  if (/^http:\/\//i.test(v)) return v.replace(/^http:/i, "https:");
  if (/^@?[A-Za-z0-9._]{1,30}$/.test(v) && !v.includes("..")) return `https://instagram.com/${v.replace(/^@/, "")}`;
  if (/^[^\s/]+\.[^\s/]+/.test(v)) return `https://${v}`;
  return v;
}
