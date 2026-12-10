import Image from "next/image";
import { pen, serif } from "../font";
import LetterBody from "./LetterBody";
import styles from "./letter.module.css";

// 히어로 밑: 화면 가득 고관호 대표 흑백 사진과 큰 이름이 멈춰 있고, 편지지가 그 위로 올라와 덮는다.
// (시안 3개 중 2번 "뒤에 크게", 2026-12-10)
export default function Letter() {
  return (
    <section
      className={`${styles.letter} ${serif.variable} ${pen.variable}`}
      aria-labelledby="golilla-letter-title">
      <div className={styles.stage}>
        <p className={styles.giant} aria-hidden="true">
          고관호
        </p>
        <Image
          className={styles.portrait}
          src="/gisal-assets/restory-field-cutout-v2.png"
          width={1600}
          height={1589}
          alt="고릴라상부장 고관호 대표"
          sizes="(max-width: 768px) 130vw, 90vh"
        />
        <p className={styles.stageCaption}>{"// 고릴라상부장 대표"}</p>
      </div>

      <div className={styles.over}>
        <h2 id="golilla-letter-title" className={styles.srOnly}>
          고릴라상부장 고관호 대표의 편지
        </h2>
        <article className={styles.paper}>
          <LetterBody />
        </article>
      </div>
    </section>
  );
}
