import Link from "next/link";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import KakaoIcon from "@/app/components/KakaoIcon";
import GolillaLogo from "./GolillaLogo";
import styles from "./GolillaFooter.module.css";

// 네브바와 같은 기살 스타일 푸터. 사업자 정보는 리스토리 푸터와 같다.
export default function GolillaFooter() {
  return (
    <footer className={styles.foot}>
      <div className={styles.in}>
        <div className={styles.head}>
          <Link className={styles.home} href="/golillaupper" aria-label="고릴라상부장 첫 화면으로">
            <GolillaLogo />
          </Link>
        </div>

        <div className={styles.contact}>
          <p className={styles.label}>{"// 상담"}</p>
          <a
            className={styles.phone}
            href={buildTrackedContactPath("phone", "golillaupper_footer")}
            data-cta="golillaupper_footer_phone">
            1688-2957
          </a>
          <p className={styles.hours}>전화 상담 09:00–21:00</p>
          <a
            className={styles.pill}
            href={buildTrackedContactPath("kakao", "golillaupper_footer")}
            target="_blank"
            rel="noopener noreferrer"
            data-cta="golillaupper_footer_kakao">
            <KakaoIcon size={15} />
            {KAKAO_CTA_LABEL}
          </a>
        </div>

        <div className={styles.legal}>
          <p>
            <span>상호 리스토리 스튜디오</span> · <span>대표 고현호</span> ·{" "}
            <span>사업자등록번호 692-55-00721</span>
            <br />
            인천광역시 서구 염곡로498번안길 5-13, 302호(가정동)
          </p>
          <Link href="/request#privacy-consent">상담 접수 개인정보 수집·이용 안내</Link>
        </div>
      </div>
    </footer>
  );
}
