/** 메이트 센터 아이콘: 대표가 준 기준 견본의 선 모양 그대로 */
const PATH = {
  home: "M4 11.5 12 5l8 6.5V21H4zM10 21v-6h4v6",
  inbox: "M4 14 7 6h10l3 8v6H4zM4 14h5.5l1 2h3l1-2H20",
  calendar: "M4 7h16v14H4zM4 11h16M8 4v4M16 4v4",
  tag: "M4 5h8l8 8-8 8-8-8zM8 9h.01",
  user: "M8 9a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 22c0-4.7 3.2-7 8-7s8 2.3 8 7",
};
export type MateIconName = keyof typeof PATH;

const line = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const MateIcon = ({ name, on }: { name: MateIconName; on: boolean }) => <svg viewBox="0 0 24 24" className="size-6" strokeWidth={on ? 2 : 1.5} {...line}><path d={PATH[name]} /></svg>;
/** dot: 읽지 않은 알림이 있을 때 붉은 점 */
export const BellIcon = ({ dot }: { dot: boolean }) => <svg viewBox="0 0 26 26" className="size-[26px]" strokeWidth={1.75} {...line}><path d="M6 18v-5a6 6 0 0 1 12 0v5l2 2H4zM10 23h4" />{dot && <circle cx="20" cy="6" r="4.75" fill="#a3322a" stroke="var(--background)" strokeWidth={1.5} />}</svg>;
export const Chevron = ({ to }: { to: "prev" | "next" }) => <svg viewBox="0 0 26 26" className="size-[26px]" strokeWidth={1.75} {...line}><path d={to === "prev" ? "M15 5 8 12l7 7" : "M8 5l7 7-7 7"} /></svg>;
export const Dots = () => <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg>;
