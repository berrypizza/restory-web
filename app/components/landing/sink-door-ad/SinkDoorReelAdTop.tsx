import Image from "next/image";
import KakaoIcon from "@/app/components/KakaoIcon";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import { BeforeAfterSlider } from "../premium/Blocks";
import a from "./sinkDoorAd.module.css";
import r from "./reelAd.module.css";

/*
 * 인스타 릴스 광고(1인칭 문짝 설치, 2026-12-24~31) 전용 랜딩의 윗부분 — /landing/sink-door-kitchen
 * 첫 화면은 릴스가 그대로 이어지는 모습이다: 경첩을 다는 장면, 위쪽 검정 이름표, 릴스 자막을 이은 제목.
 * 바로 아래에 다른 집 전후와 그 집 후기(실제 후기 그대로)가 오고, 그 밑은 싱크대 문짝 페이지 본문이다.
 * 가격 없음, 검색 노출 안 함.
 */
const CTA = "sink_door_reel_ad_hero";

function ReelHero() {
  return (
    <section data-service-section="hero" id="sink-door-outcome" className={r.hero}>
      <div className={r.scene}>
        <Image src="/images/door/reel-door-hinges.webp" alt="새 싱크대 문짝에 경첩을 다는 모습" fill preload sizes="(min-width: 700px) 560px, 100vw" />
      </div>
      <div className={r.inner}>
        <p className={r.tag}>싱크대 문짝 교체 1인칭 대표 시점</p>
        <div className={r.bottom}>
          <h1 className={r.title}>
            <span className={r.thin}>내부가 멀쩡하면</span>
            문짝 교체만 하면 돼요
          </h1>
          <p className={r.lead}>싱크대를 통째로 바꿀 필요가 없어요.</p>
          <div className={r.talk} data-sink-door-contact>
            <a href={buildTrackedContactPath("kakao", CTA)} className={r.kakao} data-cta={CTA}>
              <KakaoIcon />
              {KAKAO_CTA_LABEL}
            </a>
            <a href={buildTrackedContactPath("phone", `${CTA}_phone`)} className={r.phone} data-cta={`${CTA}_phone`}>
              1688-2957 전화 문의
            </a>
          </div>
          <ul className={r.chips}>
            <li>사진 2장이면 예상 견적</li>
            <li>댐핑 경첩 무료 교체</li>
            <li>3년 무상 A/S</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/* 인천 부평구 주방 전후 + 그 집 후기 */
function BupyeongBlock() {
  return (
    <section data-service-section="service_overview" className={a.cause}>
      <div className={a.wrap}>
        <p className={a.kicker}>인천 부평구 주방</p>
        <h2 className={a.h2}>
          몸통은 그대로,
          <br />
          <span className={a.hl}>문짝만</span> 새로 달았어요
        </h2>
        <p className={a.body}>
          긁히고 까진 <b>문짝만</b> 바꿨어요. 상판·타일·몸통은 그대로예요.
        </p>
        <div className={a.slider}>
          <BeforeAfterSlider
            before="/images/cases/case-017-before.jpg"
            after="/images/cases/case-017-after.jpg"
            beforeAlt="인천 부평구 긁히고 까진 싱크대 문짝 (교체 전)"
            afterAlt="인천 부평구 문짝만 새로 단 싱크대 (교체 후)"
          />
        </div>
        <blockquote className={a.review}>
          <p>&ldquo;주방 갈 때마다 보면서 스트레스였는데 까진 거 없어져서 좋네요!&rdquo;</p>
          <cite>인천 부평구 고객님 후기</cite>
        </blockquote>
      </div>
    </section>
  );
}

export default function SinkDoorReelAdTop() {
  return (
    <>
      <ReelHero />
      <BupyeongBlock />
    </>
  );
}
