import type { Metadata } from "next";
import Sinkdoorreformlanding from "@/app/components/landing/Sinkdoorreformlanding";
import SinkDoorAdTop from "@/app/components/landing/sink-door-ad/SinkDoorAdTop";
import { withLandingSeo } from "@/lib/landing-seo";

// 메타 광고 '물에 불은 문짝' 전용: 광고와 같은 첫 화면 + 원인 설명, 그 아래는 기존 문짝 페이지 본문
// (광고 링크로만 들어옴, 검색 노출 안 함)
export const metadata: Metadata = withLandingSeo({
  title: "부푼 싱크대 문짝, 덮지 말고 교체 | 리스토리",
  description: "싱크대 아래 문짝이 부풀었다면 모서리 접착선으로 물이 스며든 거예요. 리스토리는 UV·PET 문짝을 새로 맞춰 교체해요. 사진 2장이면 예상 견적부터 알려 드려요.",
  alternates: { canonical: "/landing/sink-door-swollen" },
  openGraph: {
    title: "부푼 싱크대 문짝, 덮지 말고 교체 | 리스토리",
    description: "사진 2장이면 바꿀 범위와 예상 견적을 먼저 알려 드려요.",
    url: "https://www.restorystudio.co.kr/landing/sink-door-swollen",
    images: [{ url: "/images/door/edge-water-damage.jpg", width: 4000, height: 3000, alt: "물이 스며들어 불어 터진 싱크대 문짝 모서리" }],
  },
  robots: { index: false, follow: true, googleBot: { index: false, follow: true } },
});

export default function Page() {
  return <Sinkdoorreformlanding ad={{ top: <SinkDoorAdTop />, keyword: "meta_swollen_door" }} />;
}
