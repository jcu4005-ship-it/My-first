/** 버튼 이름에서 "처리 중"과 "끝났음" 문구를 만든다. 예: 수락하기 → 수락 중… / 수락했습니다 */
const SPECIAL: [string, string, string][] = [
  ["지우기", "지우는 중…", "지웠습니다"], ["숨기기", "숨기는 중…", "숨겼습니다"], ["남기기", "남기는 중…", "남겼습니다"], ["나가기", "나가는 중…", "나갔습니다"], ["빼기", "빼는 중…", "뺐습니다"],
  ["닫기", "닫는 중…", "닫았습니다"], ["보이기", "보이는 중…", "보이게 했습니다"], ["로그인", "로그인 중…", "로그인했습니다"], ["링크 받기", "링크 보내는 중…", "링크를 보냈습니다"], ["비밀번호 변경", "비밀번호 변경 중…", "비밀번호를 변경했습니다"],
  ["보내기", "보내는 중…", "보냈습니다"], ["올리기", "올리는 중…", "올렸습니다"], ["바꾸기", "바꾸는 중…", "바꿨습니다"], ["표시", "표시하는 중…", "표시했습니다"],
];
const find = (label: string) => SPECIAL.find(([end]) => label.endsWith(end));
const head = (label: string, end: string) => label.slice(0, -end.length);

export function doing(label: string) {
  const s = find(label);
  if (s) return head(label, s[0]) + s[1];
  return label.endsWith("하기") ? `${head(label, "하기")} 중…` : "처리 중…";
}

export function did(label: string) {
  const s = find(label);
  if (s) return head(label, s[0]) + s[2];
  return label.endsWith("하기") ? `${head(label, "하기")}했습니다` : "처리했습니다";
}
