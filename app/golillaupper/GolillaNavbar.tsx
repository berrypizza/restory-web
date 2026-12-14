import Link from "next/link";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import KakaoIcon from "@/app/components/KakaoIcon";
import GolillaLogo from "./GolillaLogo";
import styles from "./GolillaNavbar.module.css";

export default function GolillaNavbar() {
  return (
    <header className={styles.top}>
      <div className={styles.in}>
        <Link className={styles.home} href="/golillaupper" aria-label="고릴라상부장 첫 화면으로">
          <GolillaLogo />
        </Link>
        <a
          className={styles.back}
          href={buildTrackedContactPath("kakao", "golillaupper_nav")}
          target="_blank"
          rel="noopener noreferrer"
          data-cta="golillaupper_nav_kakao">
          <KakaoIcon size={15} />
          {KAKAO_CTA_LABEL}
        </a>
      </div>
    </header>
  );
}
