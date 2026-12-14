"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { buildTrackedContactPath, KAKAO_CTA_LABEL } from "@/lib/attribution";
import KakaoIcon from "@/app/components/KakaoIcon";
import styles from "./terminal.module.css";

// CTA (시안 3개 중 3번 "터미널", 2026-12-10): 기살 로고처럼 ">_" 터미널. 화면에 들어오면 한 줄씩 타이핑되고,
// 보내면 되는 사진 2장 예시가 위에서부터 불러와지듯 뜨고, 고를 수 있는 줄 두 개가 그대로 카톡·전화 버튼이다.
const at = (i: number) => ({ "--i": i }) as CSSProperties;

export default function CtaTerminal() {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setOn(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section className={styles.cta} aria-labelledby="golilla-cta">
      <div ref={ref} className={`${styles.term} ${on ? styles.on : ""}`}>
        <div className={styles.bar} aria-hidden="true">
          <i />
          <i />
          <i />
          <span>golillaupper — 상담</span>
        </div>
        <div className={styles.body}>
          <h2 id="golilla-cta" className={styles.line} style={at(0)}>
            <span className={styles.prompt} aria-hidden="true">
              {">_"}
            </span>{" "}
            상부장 상담을 시작할까요?
          </h2>
          <p className={`${styles.line} ${styles.hint}`} style={at(1)}>
            {"// 사진 2장 + 사는 동네면 충분해요"}
          </p>
          {/* 보내면 되는 사진 예시: 같은 현장을 넓게 한 장, 가까이 한 장 */}
          <div className={styles.photos} style={at(2)} aria-hidden="true">
            <figure>
              <span>
                <Image src="/images/golillaupper/fall-before.jpg" alt="" fill sizes="(min-width: 900px) 200px, 45vw" className={styles.photo} />
              </span>
              <figcaption>1_전체.jpg</figcaption>
            </figure>
            <figure>
              <span>
                <Image
                  src="/images/golillaupper/fall-before.jpg"
                  alt=""
                  fill
                  sizes="(min-width: 900px) 200px, 45vw"
                  className={`${styles.photo} ${styles.close}`}
                />
              </span>
              <figcaption>2_가까이.jpg</figcaption>
            </figure>
          </div>
          <ul className={styles.opts}>
            <li className={styles.line} style={at(3)}>
              <a
                href={buildTrackedContactPath("kakao", "golillaupper_cta")}
                target="_blank"
                rel="noopener noreferrer"
                data-cta="golillaupper_cta_kakao">
                <span className={styles.key}>[1]</span> <KakaoIcon /> {KAKAO_CTA_LABEL} <em>추천</em>
              </a>
            </li>
            <li className={styles.line} style={at(4)}>
              <a href={buildTrackedContactPath("phone", "golillaupper_cta")} data-cta="golillaupper_cta_phone">
                <span className={styles.key}>[2]</span> 전화하기 1688-2957 <small>09:00–21:00</small>
              </a>
            </li>
          </ul>
          <p className={`${styles.line} ${styles.cursor}`} style={at(5)} aria-hidden="true">
            {">"} <span className={styles.caret} />
          </p>
        </div>
      </div>
    </section>
  );
}
