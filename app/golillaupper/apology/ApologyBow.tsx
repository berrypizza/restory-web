"use client";

import { useEffect, useRef } from "react";
import styles from "./bow.module.css";

// 출장 지역 사과문 (시안 3개 중 3번 "꾸벅 인사", 2026-12-10): 꾸벅 인사. 화면이 멈춘 채 스크롤하면 큰 "죄송합니다." 글자들이
// 한 글자씩 차례로 허리를 숙였다가(앞으로 기울었다가) 다시 일어난다.
const NAV_H = 55;
const WORD = "죄송합니다.";
const BOW = 62; // 가장 깊이 숙일 때 각도
const STAGGER = 0.06;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => 0.5 - Math.cos(Math.PI * v) / 2;

// 0→숙임→버팀→일어남: 0~0.38 숙이고, 0.38~0.62 숙인 채, 0.62~1 일어난다
function bowAt(x: number) {
  if (x <= 0 || x >= 1) return 0;
  if (x < 0.38) return ease(x / 0.38);
  if (x < 0.62) return 1;
  return 1 - ease((x - 0.62) / 0.38);
}

export default function ApologyBow() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = ref.current;
    if (!section) return;
    const chars = [...section.querySelectorAll<HTMLElement>("[data-ch]")];
    const kk = section.querySelector<HTMLElement>("[data-kk]");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      const stage = section.firstElementChild as HTMLElement;
      const run = section.offsetHeight - stage.offsetHeight;
      const p = clamp01((NAV_H - section.getBoundingClientRect().top) / Math.max(1, run));
      const t = clamp01((p - 0.12) / 0.76);
      const span = 1 - STAGGER * (chars.length - 1);
      let deepest = 0;
      chars.forEach((ch, i) => {
        const f = bowAt((t - i * STAGGER) / span);
        deepest = Math.max(deepest, f);
        ch.style.transform = `rotateX(${-BOW * f}deg)`;
        ch.style.filter = f > 0.02 ? `brightness(${1 - 0.35 * f})` : "";
      });
      if (kk) kk.style.opacity = String(clamp01((deepest - 0.6) / 0.3));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section ref={ref} className={styles.bow} aria-labelledby="golilla-apology">
      <div className={styles.stage}>
        <p className={styles.label}>{"// 출장 지역"}</p>
        <p className={styles.lead}>
          모든 분들을 도와드리고 싶지만,
          <br />
          제 몸은 1개라서
          <br />
          <strong>수도권 위주로</strong> 가능합니다.
        </p>
        <h2 id="golilla-apology" className={styles.sorry} aria-label={WORD}>
          {[...WORD].map((ch, i) => (
            <span key={i} data-ch={i} className={ch === "." ? styles.dot : undefined} aria-hidden="true">
              {ch}
            </span>
          ))}
        </h2>
        <p className={styles.kkubeok} data-kk aria-hidden="true">
          {">_ 꾸벅"}
        </p>
      </div>
    </section>
  );
}
