/** 관리자 표의 칸 제목. PC에서만 보인다 (휴대폰은 두 줄로 접혀 칸이 없다). 눈으로 줄을 맞추는 용도라 화면 읽기에는 숨긴다 */
export function LineHead({ name, status = "상태", cols, face = true }: { name: string; status?: string; cols: string[]; face?: boolean }) {
  return (
    <div aria-hidden className="line-head">
      {face && <span className="w-9" />}
      <span className="line-body"><span className="line-main"><span>{name}</span><span>{status}</span></span><span className="line-sub">{cols.map((c) => <span key={c}>{c}</span>)}</span></span>
      <span className="w-5" />
    </div>
  );
}
