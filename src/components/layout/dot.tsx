import type { LucideIcon } from "lucide-react";

import { hueOf, type Hue } from "@/config/service-icons";

/** 파스텔 바탕의 둥근 그림. 그림이 없으면 이름 첫 글자 */
export const Dot = ({ icon: Icon, name = "", hue }: { icon?: LucideIcon; name?: string; hue?: Hue }) => (
  <span aria-hidden className="dot" data-hue={hue ?? hueOf(name)}>{Icon ? <Icon className="size-6" strokeWidth={1.7} /> : [...name.trim()][0] ?? "?"}</span>
);
