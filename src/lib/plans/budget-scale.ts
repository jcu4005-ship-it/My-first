/**
 * 예산 선의 눈금(만원). 왼쪽 절반은 100~1,000만원을 10만원씩, 오른쪽 절반은 1,000~5,000만원을 100만원씩 (2027-01-01 G4).
 * 선 위의 자리는 0~720. 왼쪽 한 칸은 4, 오른쪽 한 칸은 9라서 가운데(360)가 정확히 1,000만원이다.
 */
export const SCALE_END = 720, MAN_MIN = 100, MAN_MID = 1000, MAN_MAX = 5000;
const MID = SCALE_END / 2;

export function manToPos(man: number): number {
  const m = Math.min(MAN_MAX, Math.max(MAN_MIN, man));
  return Math.round(m <= MAN_MID ? ((m - MAN_MIN) / 10) * 4 : MID + ((m - MAN_MID) / 100) * 9);
}

export function posToMan(pos: number): number {
  const p = Math.min(SCALE_END, Math.max(0, pos));
  return p <= MID ? MAN_MIN + Math.round(p / 4) * 10 : MAN_MID + Math.round((p - MID) / 9) * 100;
}

/** 방향키나 화면 읽기로 조금만 움직였을 때: 눈금 한 칸만큼 올리거나 내린다 */
export function stepMan(man: number, up: boolean): number {
  const m = Math.min(MAN_MAX, Math.max(MAN_MIN, man));
  if (up) return m < MAN_MID ? (Math.floor(m / 10) + 1) * 10 : Math.min(MAN_MAX, (Math.floor(m / 100) + 1) * 100);
  return m <= MAN_MID ? Math.max(MAN_MIN, (Math.ceil(m / 10) - 1) * 10) : Math.max(MAN_MID, (Math.ceil(m / 100) - 1) * 100);
}
