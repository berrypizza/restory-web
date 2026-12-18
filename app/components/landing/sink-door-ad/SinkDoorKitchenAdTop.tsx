import { BeforeAfterSlider } from "../premium/Blocks";
import AdHero from "./AdHero";
import a from "./sinkDoorAd.module.css";

/*
 * 메타 광고 '매일 보는 주방'(매거진형 감성2) 전용 랜딩의 윗부분.
 * 광고 1장째("다른 데는 다 정리했는데 / 주방만 계속 걸려요", 인천 부평구 교체 전 사진)를 그대로 잇고,
 * 광고 2장째(같은 부평 주방 전후 + 그 집 후기)가 바로 답하고, 그 아래는 기존 싱크대 문짝 페이지 본문이
 * '서비스 상세' 탭·형제 사진부터 그대로 이어진다 (가격 없음, 검색 노출 안 함). 후기는 실제 고객 후기 그대로.
 * 주소: /landing/sink-door-kitchen
 */

/* 광고 2장째: 부평 주방 전후 + 그 집 후기 */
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

export default function SinkDoorKitchenAdTop() {
  return (
    <>
      {/* 광고 1장째 그대로 */}
      <AdHero
        photo="/images/cases/case-017-before.jpg"
        photoAlt="인천 부평구 긁히고 까진 싱크대 문짝 (교체 전)"
        photoPosition="34% 50%"
        lineThin="다른 데는 다 정리했는데"
        lineBold="주방만 계속 걸려요"
        caption={
          <>
            <b>인천 부평구</b> 실제 현장 · 교체 전
          </>
        }
        lead="몸통은 그대로, 문짝만 새로 맞춰요."
        cta="sink_door_kitchen_ad_hero"
      />
      {/* 광고 2장째: 같은 주방의 교체 후 */}
      <BupyeongBlock />
    </>
  );
}
