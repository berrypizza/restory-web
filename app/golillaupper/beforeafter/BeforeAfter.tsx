"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import styles from "./beforeafter.module.css";

// 비포·애프터: "상부장 진짜 떨어지나요?"
// 경기 부천 현장(case-002, 시공목이 썩어 상부장이 통째로 떨어진 집) 사진 한 장이 화면에 멈춰 있고,
// 스크롤하면 주황 화살표(<)가 오른쪽에서 왼쪽으로 지나가고, 화살표가 지나간 자리부터 수리 후 사진으로 바뀐다.
// 화살표 앞선(왼쪽)은 또렷하게, 지나간 뒤쪽(오른쪽)에만 번진 잔상이 남는다.
// 사진은 원본(4000px)을 1600px로 줄인 사본 public/images/golillaupper/fall-*.jpg
const NAV_H = 55;
const DEPTH = 0.32; // 화살표 깊이 (사진 높이 대비, 폭의 45%를 넘지 않게)
const REGION = "경기 부천";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export default function BeforeAfter() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const stage = section.firstElementChild as HTMLElement;
    const after = section.querySelector<HTMLElement>("[data-after]");
    const frame = after?.parentElement;
    const bands = [...section.querySelectorAll<HTMLElement>("[data-band]")];
    const trailClip = section.querySelector<HTMLElement>("[data-trail-clip]");
    if (!after || !frame) return;
    const tags = section.querySelectorAll("[data-tag]");
    let raf = 0;

    const update = () => {
      raf = 0;
      const r = section.getBoundingClientRect();
      const run = section.offsetHeight - stage.offsetHeight;
      const p = clamp01((NAV_H - r.top) / Math.max(1, run));
      // 앞 18%는 before 그대로 보여 주고, 그 뒤 60% 동안 화살표가 지나간다
      const wipe = clamp01((p - 0.18) / 0.6);
      const eased = 0.5 - Math.cos(Math.PI * wipe) / 2;
      const W = frame.clientWidth;
      const H = frame.clientHeight;
      const d = Math.min(H * DEPTH, W * 0.45);
      // 화살표 끝(가운데 꼭짓점)의 x. 오른쪽 밖에서 시작해 왼쪽 밖까지 간다
      const x = W + 40 - (W + d + 80) * eased;
      const mid = H / 2;
      // 화살표 오른쪽 = 수리 후 사진
      const rightSide = `polygon(${x + d}px 0, ${W + 1}px 0, ${W + 1}px ${H}px, ${x + d}px ${H}px, ${x}px ${mid}px)`;
      after.style.clipPath = rightSide;
      // 번짐 잔상은 화살표 오른쪽에서만 보이게 잘라서, 앞선이 흐려지지 않게 한다
      if (trailClip) trailClip.style.clipPath = rightSide;
      // 주황 띠: 경계선에서 오른쪽으로 from~to px
      bands.forEach((band) => {
        const [a, b] = band.dataset.band!.split(",").map(Number);
        band.style.clipPath = `polygon(${x + d + a}px 0, ${x + d + b}px 0, ${x + b}px ${mid}px, ${x + d + b}px ${H}px, ${x + d + a}px ${H}px, ${x + a}px ${mid}px)`;
      });
      tags[0]?.classList.toggle(styles.on, wipe < 0.5);
      tags[1]?.classList.toggle(styles.on, wipe >= 0.5);
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section ref={sectionRef} className={styles.section} aria-labelledby="golilla-before-after">
      <div className={styles.stage}>
        <div className={styles.copy}>
          <p className={styles.label}>{"// 비포 · 애프터"}</p>
          <h2 id="golilla-before-after" className={styles.title}>
            상부장
            <br />
            <span className={styles.keep}>진짜 떨어지나요?</span>
          </h2>
          <p className={styles.lead}>
            10집 방문하면 <span className={styles.keep}>1~2집은 떨어진 현장입니다.</span>
          </p>
        </div>

        <figure className={styles.frame}>
          <Image
            className={styles.photo}
            src="/images/golillaupper/fall-before.jpg"
            alt={`${REGION} 상부장이 통째로 떨어진 현장 (수리 전)`}
            fill
            sizes="(max-width: 899px) 100vw, 46vh"
          />
          <Image
            data-after
            className={styles.photo}
            style={{ clipPath: "inset(0 0 0 100%)" }}
            src="/images/golillaupper/fall-after.jpg"
            alt={`${REGION} 상부장을 다시 단 모습 (수리 후)`}
            fill
            sizes="(max-width: 899px) 100vw, 46vh"
          />
          {/* 주황 화살표: 오른쪽으로 갈수록 옅어지는 번짐 잔상(겹친 띠 4개) + 또렷한 앞선 */}
          <span className={styles.arrow} data-trail-clip aria-hidden="true">
            <span className={styles.trailBlur}>
              <span className={styles.band} data-band="0,140" style={{ opacity: 0.07 }} />
              <span className={styles.band} data-band="0,90" style={{ opacity: 0.14 }} />
              <span className={styles.band} data-band="0,48" style={{ opacity: 0.28 }} />
              <span className={styles.band} data-band="0,20" style={{ opacity: 0.55 }} />
            </span>
          </span>
          <span className={styles.arrow} aria-hidden="true">
            <span className={`${styles.band} ${styles.core}`} data-band="0,9" />
          </span>
          <p className={styles.tags} aria-hidden="true">
            <span data-tag className={styles.on}>
              BEFORE
            </span>
            <span data-tag>AFTER</span>
          </p>
          <figcaption className={styles.meta}>
            <span className={styles.prompt}>&gt;_</span> {REGION} · 2026.05 · 시공목이 썩어 통째로 추락{" "}
            <Link className={styles.more} href="/cases/case-002">
              현장 기록 →
            </Link>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
