/** 사업자등록번호(10자리) 규칙. DB 함수(private.is_valid_business_number)와 같은 계산이며, DB가 마지막으로 다시 확인한다. */

export function normalizeBusinessNumber(input: string): string {
  return input.replace(/\D/g, "");
}

export function isValidBusinessNumber(input: string): boolean {
  const n = normalizeBusinessNumber(input);
  if (!/^\d{10}$/.test(n) || /^0+$/.test(n)) return false; // 모두 0이어도 검산은 맞으므로 따로 거절한다
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(n[i]) * weights[i];
  sum += Math.floor((Number(n[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(n[9]);
}

/** 앞 3자리만 보이게 가린다 (예: 100-**-*****) */
export function maskBusinessNumber(input: string): string {
  const n = normalizeBusinessNumber(input);
  return n ? `${n.slice(0, 3)}-**-*****` : "";
}

export const BUSINESS_REGIONS = [
  "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주",
] as const;

/** 주소가 시·도로 시작하는지. DB 함수(private.region_of_address)와 같은 이름을 쓴다 */
export const startsWithRegion = (address: string) => /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충[북남]|충청[북남]도|전[북남]|전라[북남]도|경[북남]|경상[북남]도|제주)/.test(address.trim());

export const BUSINESS_TYPE_LABEL: Record<string, string> = { individual: "개인사업자", corporate: "법인사업자" };

/** 사업자등록증 파일 규칙 (비공개 저장소 business-docs, DB 저장소 설정도 같은 한도) */
export const BUSINESS_DOC_BUCKET = "business-docs";
export const BUSINESS_DOC_MAX_BYTES = 10 * 1024 * 1024;
export const BUSINESS_DOC_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const BUSINESS_DOC_EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
export const BUSINESS_DOC_MIME_BY_EXT: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };
