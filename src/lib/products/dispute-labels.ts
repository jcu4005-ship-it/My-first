/** 신고 종류 라벨 (클라이언트에서도 쓸 수 있도록 server-only 없이 분리) */
export const DISPUTE_CATEGORY_LABEL = {
  no_show: "약속한 날 나타나지 않음",
  quality: "진행·품질이 약속과 다름",
  price_change: "금액·조건이 달라짐",
  communication: "연락이 되지 않음",
  other: "기타",
} as const;
