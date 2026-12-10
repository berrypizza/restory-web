import GolillaFooter from "./GolillaFooter";
import GolillaNavbar from "./GolillaNavbar";
import { plexMono } from "./font";
import styles from "./golilla.module.css";

// 고릴라상부장 페이지는 리스토리 네브바·푸터 대신 자기 것을 쓴다
// (리스토리 것은 LayoutBody·Footer에서 이 주소일 때 뺀다)
export default function GolillaUpperLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${styles.page} ${plexMono.variable}`}>
      {/* 기살과 같은 본문 글꼴 (head로 올라간다) */}
      <link
        rel="stylesheet"
        href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        precedence="default"
      />
      <GolillaNavbar />
      {children}
      <GolillaFooter />
    </div>
  );
}
