/** 관리자 목록의 내용: 가운뎃점으로 이어 쓰지 않고 "이름 / 값"을 한 줄씩 나눈다. 빈 값은 뺀다 */
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="facts">
      {items.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}
