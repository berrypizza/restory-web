import type { Metadata } from "next";
import Sinkdoorreformlanding from "@/app/components/landing/Sinkdoorreformlanding";
import SinkDoorReelAdTop from "@/app/components/landing/sink-door-ad/SinkDoorReelAdTop";
import { withLandingSeo } from "@/lib/landing-seo";

// 인스타 릴스 광고(1인칭 문짝 설치) 전용: 릴스가 이어지는 첫 화면 + 다른 집 전후, 그 아래는 기존 문짝 페이지 본문
// (광고 링크로만 들어옴, 검색 노출 안 함. 12/18~23에는 '매일 보는 주방' 카드 광고의 랜딩이었다)
export const metadata: Metadata = withLandingSeo({
  title: "내부가 멀쩡하면 문짝만 교체 | 리스토리",
  description: "몸통·상판·타일은 그대로 두고 싱크대 문짝만 새로 맞춰요. 사진 2장이면 바꿀 범위와 예상 견적을 먼저 알려 드려요.",
  alternates: { canonical: "/landing/sink-door-kitchen" },
  openGraph: {
    title: "내부가 멀쩡하면 문짝만 교체 | 리스토리",
    description: "사진 2장이면 바꿀 범위와 예상 견적을 먼저 알려 드려요.",
    url: "https://www.restorystudio.co.kr/landing/sink-door-kitchen",
    images: [{ url: "/images/cases/case-017-after.jpg", width: 960, height: 720, alt: "인천 부평구 문짝만 새로 단 싱크대" }],
  },
  robots: { index: false, follow: true, googleBot: { index: false, follow: true } },
});

export default function Page() {
  return <Sinkdoorreformlanding ad={{ top: <SinkDoorReelAdTop />, keyword: "meta_reel_install" }} />;
}
