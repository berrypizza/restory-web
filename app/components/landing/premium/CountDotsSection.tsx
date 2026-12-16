import CountDots from "@/app/golillaupper/count/CountDots";
import styles from "./CountDotsSection.module.css";

// 누적 시공 3,000+건 — 고릴라상부장(/golillaupper)의 점 효과를 리스토리 토스 톤 색으로 (2026-12-16).
// 움직임은 원본 그대로: 화면에 들어오면 점 3,000개에 흩어진 순서로 불이 켜지며 숫자가 올라가고,
// 계속 내리면 점판으로 줌인되어 점 하나하나가 실제 상부장 before 사진으로 바뀐다.
const RESTORY_COLORS = {
  dim: "#e5e8eb", // 꺼진 점 (토스 grey200)
  lit: "#2a66f0", // 켜진 점 · 지역 칩의 >_
  chipBg: "rgba(255, 255, 255, 0.94)",
  chipText: "#191f28",
};

const SECTION_ATTRS = { "data-service-section": "count" };

type CountDotsSectionProps = {
  total?: number;
  lead?: string;
  caption?: string;
  atlas?: { small: string; large: string; labels: readonly string[] };
};

// 기본 = 상부장 (3,000건 · 상부장 before 사진). 소파 페이지는 2,000건 · 소파 before 사진을 넘긴다 (2026-12-16)
export default function CountDotsSection(props: CountDotsSectionProps) {
  return <CountDots classes={styles} colors={RESTORY_COLORS} stillOnReducedMotion sectionAttrs={SECTION_ATTRS} {...props} />;
}
