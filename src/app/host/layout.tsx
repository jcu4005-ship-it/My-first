import { HostShell } from "@/components/shell/host-shell";

/** 메이트 영역 공통 틀. 권한 확인은 proxy.ts · 각 화면(guards) · 서버 처리 · DB(RLS)에서 각각 수행합니다. */
export default function HostLayout({ children }: LayoutProps<"/host">) {
  return <HostShell>{children}</HostShell>;
}
