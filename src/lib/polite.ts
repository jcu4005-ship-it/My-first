/**
 * DB 함수가 돌려준 안내 문구의 말투를 화면과 같은 "습니다"로 맞춘다 (J13).
 * 이미 쌓인 알림까지 같은 말투로 보이도록, DB 문구를 고치는 대신 보여 줄 때 바꾼다. 사람이 쓴 글(사유, 대화)에는 쓰지 않는다.
 */
const END = "(?=[\\s.,!?'\"”)]|$)";
const WORD: [RegExp, string][] = [
  [new RegExp(`아니에요${END}`, "g"), "아닙니다"],
  [new RegExp(`(?:이에요|예요)${END}`, "g"), "입니다"],
  [new RegExp(`해요${END}`, "g"), "합니다"],
  [new RegExp(`돼요${END}`, "g"), "됩니다"],
  [new RegExp(`드려요${END}`, "g"), "드립니다"],
  [new RegExp(`보여요${END}`, "g"), "보입니다"],
  [new RegExp(`이뤄져요${END}`, "g"), "이루어집니다"],
  [new RegExp(`겹쳐요${END}`, "g"), "겹칩니다"],
  [new RegExp(`바뀌어요${END}`, "g"), "바뀝니다"],
  [new RegExp(`(없|않|많|있|같)(?:어|아)요${END}`, "g"), "$1습니다"],
  [new RegExp(`찾아요${END}`, "g"), "찾습니다"],
];
const PAST = new RegExp(`([가-힣])어요${END}`, "g"); // 했어요, 되었어요, 왔어요: 받침이 ㅆ인 글자 뒤

export function polite(text: string): string {
  let out = text.replace(PAST, (all, c: string) => ((c.charCodeAt(0) - 0xac00) % 28 === 20 ? `${c}습니다` : all));
  for (const [re, to] of WORD) out = out.replace(re, to);
  return out;
}
