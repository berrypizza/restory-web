"use client";

import { useEffect, useRef } from "react";
import golillaStyles from "./count.module.css";

// 누적 시공 3,000+건 (시안 3개 중 2번 "점 → before 사진 줌인", 2026-12-10)
// 1) 화면에 들어오면 점 3,000개(점 하나 = 시공 1건)에 주황 불이 흩어진 순서로 켜지며 숫자가 올라간다.
// 2) 계속 스크롤하면 점판으로 확 줌인: 점이 커지면서 하나하나가 리스토리 상부장 before 사진으로 바뀐다.
// 사진은 히어로 벽과 같은 묶음(atlas)을 쓴다. 칸 순서·지역 이름은 scripts/golillaupper-atlas.browser.js와 같다.
// 리스토리 상부장 랜딩도 같은 효과를 색만 바꿔 쓴다 (app/components/landing/premium/CountDotsSection, 2026-12-16).
const DEFAULT_TOTAL = 3000;
const COUNT_MS = 2600;
const ATLAS_COLS = 8;
const NAV_H = 55;

// 기본값 = 고릴라상부장 (검정 바탕 · 주황 불)
const GOLILLA_COLORS = {
  dim: "rgba(246, 242, 234, 0.08)", // 꺼진 점
  lit: "#e8571a", // 켜진 점 · 지역 칩의 >_
  chipBg: "rgba(15, 13, 11, 0.72)", // 사진 위 지역 칩 바탕
  chipText: "rgba(246, 242, 234, 0.92)", // 지역 칩 글자
};

type CountDotsProps = {
  /** count.module.css와 같은 클래스 이름을 가진 CSS 모듈 (안 주면 고릴라 모습) */
  classes?: Readonly<Record<string, string>>;
  colors?: Partial<typeof GOLILLA_COLORS>;
  /** prefers-reduced-motion이면 줌 없이 숫자·점이 다 보인 한 장으로 멈춘다 (CSS도 높이를 줄여야 함) */
  stillOnReducedMotion?: boolean;
  /** section에 붙일 data-* 등 */
  sectionAttrs?: Readonly<Record<string, string>>;
  /** 점 개수 = 누적 시공 건수 (기본 3,000) */
  total?: number;
  /** 숫자 위 한 줄 (기본: 상부장 처짐, 추락 누적 시공) */
  lead?: string;
  /** 다 줌인했을 때 뜨는 설명 (>_ 뒤) */
  caption?: string;
  /** 줌인 사진 묶음: 같은 칸 배치(8열)의 2048·3072폭 파일과, 칸 순서대로의 지역 이름 */
  atlas?: { small: string; large: string; labels: readonly string[] };
};

const DEFAULT_LABELS: readonly string[] = [
  "서울 잠실", "서울 송파구", "인천 계양구", "서울 구로구", "서울 용산", "경기 김포", "인천 당하동", "서울 마포구",
  "서울 화곡동", "인천 부평", "서울 은평구", "경기 부천", "인천 계양구", "서울 홍제동", "서울 여의도", "서울 신림동",
  "인천 검암동", "인천 검단", "인천", "인천 석남동", "경기 부천", "서울 화곡동", "서울 사당동", "인천 서구",
  "서울 신림동", "서울 상암동", "인천 계양구", "서울 마포구", "서울 효창동", "인천 서구", "서울 사당동", "서울 신림동",
  "경기 광명", "서울 여의도", "서울 용산", "인천 부평", "경기 부천", "경기 일산", "서울 목동", "서울 구로구",
  "서울 신림동", "서울 마포구",
];

const DEFAULT_ATLAS = {
  small: "/images/golillaupper/atlas-2048.webp",
  large: "/images/golillaupper/atlas-3072.webp",
  labels: DEFAULT_LABELS,
};

// 매번 같은 결과가 나오는 난수 (새로고침해도 같은 모양)
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

export default function CountDots({
  classes = golillaStyles,
  colors,
  stillOnReducedMotion = false,
  sectionAttrs,
  total = DEFAULT_TOTAL,
  lead = "상부장 처짐, 추락 누적 시공",
  caption = "전부 리스토리 실제 상부장 before 현장",
  atlas: atlasFiles = DEFAULT_ATLAS,
}: CountDotsProps = {}) {
  const TOTAL = total;
  const LABELS = atlasFiles.labels;
  const PHOTOS = LABELS.length;
  const atlasSmall = atlasFiles.small;
  const atlasLarge = atlasFiles.large;
  const styles = classes;
  const DIM = colors?.dim ?? GOLILLA_COLORS.dim;
  const LIT = colors?.lit ?? GOLILLA_COLORS.lit;
  const CHIP_BG = colors?.chipBg ?? GOLILLA_COLORS.chipBg;
  const CHIP_TEXT = colors?.chipText ?? GOLILLA_COLORS.chipText;
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const tallyRef = useRef<HTMLSpanElement>(null);
  const plusRef = useRef<HTMLSpanElement>(null);
  const legendRef = useRef<HTMLParagraphElement>(null);
  const captionRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const text = textRef.current;
    const tally = tallyRef.current;
    const plus = plusRef.current;
    const legend = legendRef.current;
    const caption = captionRef.current;
    if (!section || !stage || !canvas || !text || !tally || !plus || !legend || !caption) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rand = random(11);
    // 점마다 몇 번째로 불이 켜지는지
    const order = Array.from({ length: TOTAL }, (_, i) => i);
    for (let i = TOTAL - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const rank = new Int32Array(TOTAL);
    order.forEach((dot, k) => (rank[dot] = k));

    // ── 사진 묶음 (히어로와 같은 파일이라 이미 받아져 있다) ──
    const small = window.matchMedia("(max-width: 768px)").matches;
    const scale = small ? 2 / 3 : 1;
    const CELL_W = 384 * scale;
    const CELL_H = 336 * scale;
    const PAD = 10.5 * scale;
    const PHOTO_W = 363 * scale; // 칸 안의 4:3 사진
    const PHOTO_H = 272.25 * scale;
    const THUMB = 64;
    let atlas: HTMLImageElement | null = null;
    let thumbs: HTMLCanvasElement | null = null; // 작은 칸용으로 미리 줄여 둔 정사각 사진
    // 사진 가운데를 정사각으로 자른다 (밑의 지역 글씨는 빼고)
    const crop = (k: number) => ({
      x: (k % ATLAS_COLS) * CELL_W + PAD + (PHOTO_W - PHOTO_H) / 2,
      y: Math.floor(k / ATLAS_COLS) * CELL_H + PAD,
      s: PHOTO_H,
    });
    const sans = getComputedStyle(stage).getPropertyValue("--sans").trim() || "sans-serif";

    let cols = 0;
    let rows = 0;
    let photoOf = new Uint8Array(TOTAL);
    let W = 0;
    let H = 0;
    let dpr = 1;
    let pitch = 8;
    let gx0 = 0;
    let gy0 = 0;
    let zMax = 20;
    let fx = 0;
    let fy = 0;
    let navH = NAV_H;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const still = stillOnReducedMotion && reduceMotion;

    let lit = 0;
    let counting = false;
    let counted = false;
    let countStart = 0;
    let raf = 0;

    // 점마다 사진 하나. 다 줌인하면 한 화면에 사진이 PC 가로 5 · 세로 3줄, 폰 가로 3 · 세로 6줄쯤 보인다.
    // 사진 번호 = (A·열 + S·행) mod 사진 수 로 규칙적으로 깔면, 그 크기 안에서는 같은 사진이 절대 두 번 나오지 않는다.
    // 그런 A·S 가운데 같은 사진끼리 가장 멀리 떨어지는 것을 고른다 (2026-12-16, 무작위 배치는 줌인 화면에 같은 사진이 겹쳐 보였음).
    const lattice = (() => {
      const P = PHOTOS;
      const hits = (A: number, S: number, dr: number, dc: number) => (A * dc + S * dr) % P === 0;
      const clear = (A: number, S: number, R: number, C: number) => {
        for (let dr = 0; dr <= R; dr++) {
          for (let dc = -C; dc <= C; dc++) {
            if (dr === 0 && dc <= 0) continue;
            if (hits(A, S, dr, dc)) return false;
          }
        }
        return true;
      };
      const gap = (A: number, S: number) => {
        let d = Infinity;
        for (let dr = 0; dr < P; dr++) {
          for (let dc = -P; dc <= P; dc++) {
            if ((dr === 0 && dc <= 0) || !hits(A, S, dr, dc)) continue;
            d = Math.min(d, dr * dr + dc * dc);
          }
        }
        return d;
      };
      const coprime = (a: number, b: number): boolean => (b === 0 ? a === 1 : coprime(b, a % b));
      // 넓은 화면부터 맞춰 보고, 사진이 너무 적으면 범위를 줄인다
      for (const [r1, c1, r2, c2] of [[3, 4, 5, 2], [2, 4, 5, 2], [2, 3, 4, 2], [1, 2, 2, 1]]) {
        let best: { A: number; S: number; d: number } | null = null;
        for (let A = 1; A < P; A++) {
          if (!coprime(A, P)) continue;
          for (let S = 1; S < P; S++) {
            if (!clear(A, S, r1, c1) || !clear(A, S, r2, c2)) continue;
            const d = gap(A, S);
            if (!best || d > best.d) best = { A, S, d };
          }
        }
        if (best) return best;
      }
      return { A: 1, S: Math.min(6, P - 1), d: 0 };
    })();
    const assignPhotos = () => {
      photoOf = new Uint8Array(TOTAL);
      for (let i = 0; i < TOTAL; i++) {
        photoOf[i] = (lattice.A * (i % cols) + lattice.S * Math.floor(i / cols)) % PHOTOS;
      }
    };

    const layout = () => {
      W = stage.clientWidth;
      H = stage.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      const nextCols = W < 600 ? 50 : 100;
      if (nextCols !== cols) {
        cols = nextCols;
        rows = Math.ceil(TOTAL / cols);
        assignPhotos();
      }
      const stageCss = getComputedStyle(stage);
      // 무대가 멈추는 높이 = 위 네브바 높이 (고릴라 55px, 리스토리 57/65px)
      navH = parseFloat(stageCss.top) || NAV_H;
      // 점판 아래로 비워 둘 높이 (리스토리 폰은 하단 상담 바만큼 더 비운다)
      const bottomRoom = parseFloat(stageCss.getPropertyValue("--dots-bottom")) || 64;
      const top = text.offsetTop + text.offsetHeight + 22;
      const avail = H - top - bottomRoom;
      pitch = Math.min(Math.min(W - 40, 940) / cols, avail / rows);
      gx0 = (W - pitch * cols) / 2;
      gy0 = top;
      // 다 줌인했을 때 가로로 사진이 몇 장 보일지
      zMax = Math.max(2, W / (W < 600 ? 2.3 : 4.2) / pitch);
      // 점판 한가운데 칸을 향해 줌인
      fx = gx0 + (Math.floor(cols / 2) + 0.5) * pitch;
      fy = gy0 + (Math.floor(rows / 2) + 0.5) * pitch;
    };

    // 0~1: 무대가 멈춘 뒤 얼마나 스크롤했나
    const zoomProgress = () => {
      if (still) return 0;
      const r = section.getBoundingClientRect();
      const run = section.offsetHeight - stage.offsetHeight;
      const p = clamp01((navH - r.top) / Math.max(1, run));
      return smooth((p - 0.12) / 0.78);
    };

    const finishCount = () => {
      counting = false;
      counted = true;
      lit = TOTAL;
      tally.textContent = TOTAL.toLocaleString("ko-KR");
      plus.style.opacity = "1";
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const draw = () => {
      raf = 0;
      const t = zoomProgress();

      // 줌이 시작되면 숫자 세기는 바로 끝낸다
      if (t > 0 && !counted) finishCount();
      if (counting) {
        const k = clamp01((performance.now() - countStart) / COUNT_MS);
        lit = Math.round(TOTAL * (1 - Math.pow(1 - k, 3)));
        tally.textContent = lit.toLocaleString("ko-KR");
        if (k >= 1) finishCount();
        else schedule();
      }

      const z = Math.exp(Math.log(zMax) * t);
      const ax = fx + (W / 2 - fx) * t;
      const ay = fy + (H / 2 - fy) * t;
      const cell = pitch * z;
      // 칸이 커질수록 점 → 사진
      const b = smooth((cell - 8) / 18);
      const d = cell * (0.6 + 0.32 * b);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 화면에 보이는 칸만 그린다
      const toCol = (x: number) => ((x - ax) / z + fx - gx0) / pitch - 0.5;
      const toRow = (y: number) => ((y - ay) / z + fy - gy0) / pitch - 0.5;
      const c0 = Math.max(0, Math.floor(toCol(-cell)));
      const c1 = Math.min(cols - 1, Math.ceil(toCol(W + cell)));
      const r0 = Math.max(0, Math.floor(toRow(-cell)));
      const r1 = Math.min(rows - 1, Math.ceil(toRow(H + cell)));
      const sx = (c: number) => ax + (gx0 + (c + 0.5) * pitch - fx) * z;
      const sy = (r: number) => ay + (gy0 + (r + 0.5) * pitch - fy) * z;
      const g = ctx;

      if (b < 1) {
        g.globalAlpha = 1 - b;
        const rad = d / 2;
        for (const on of [false, true]) {
          g.beginPath();
          for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
              const i = r * cols + c;
              if (i >= TOTAL || rank[i] < lit !== on) continue;
              const x = sx(c);
              const y = sy(r);
              g.moveTo(x + rad, y);
              g.arc(x, y, rad, 0, Math.PI * 2);
            }
          }
          g.fillStyle = on ? LIT : DIM;
          g.fill();
        }
      }

      if (b > 0 && atlas && thumbs) {
        g.globalAlpha = b;
        const big = d * dpr > THUMB * 1.25;
        const round = d > 56;
        const corner = Math.min(14, d * 0.06);
        const fs = Math.min(14, d * 0.075);
        const label = d >= 120;
        if (label) {
          g.font = `600 ${fs}px ${sans}`;
          g.textBaseline = "middle";
        }
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const i = r * cols + c;
            if (i >= TOTAL) continue;
            const k = photoOf[i];
            const x = sx(c) - d / 2;
            const y = sy(r) - d / 2;
            if (round) {
              g.save();
              g.beginPath();
              g.roundRect(x, y, d, d, corner);
              g.clip();
            }
            if (big) {
              const src = crop(k);
              g.drawImage(atlas, src.x, src.y, src.s, src.s, x, y, d, d);
            } else {
              g.drawImage(thumbs, (k % ATLAS_COLS) * THUMB, Math.floor(k / ATLAS_COLS) * THUMB, THUMB, THUMB, x, y, d, d);
            }
            if (round) g.restore();
            if (label) {
              // 지역 이름 칩 (>_ 서울 용산)
              const name = LABELS[k];
              const promptW = g.measureText(">_ ").width;
              const w = promptW + g.measureText(name).width + fs * 1.4;
              const h = fs * 2;
              const lx = x + fs * 0.7;
              const ly = y + d - h - fs * 0.7;
              g.fillStyle = CHIP_BG;
              g.beginPath();
              g.roundRect(lx, ly, w, h, h / 2);
              g.fill();
              g.fillStyle = LIT;
              g.fillText(">_", lx + fs * 0.7, ly + h / 2);
              g.fillStyle = CHIP_TEXT;
              g.fillText(name, lx + fs * 0.7 + promptW, ly + h / 2);
            }
          }
        }
      }
      g.globalAlpha = 1;

      // 글자는 줌이 시작되면 빠지고, 끝 무렵 설명이 뜬다
      const fade = String(1 - clamp01(t * 5));
      text.style.opacity = fade;
      legend.style.opacity = fade;
      caption.style.opacity = String(clamp01((t - 0.7) / 0.2));
    };

    // 사진 묶음은 점판이 가까워질 때 받는다 (고릴라는 히어로에서 이미 받아 둔 파일, 리스토리는 여기서 처음 받는다).
    // 줌이 없는 정지 모드면 받지 않는다.
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      atlas = img;
      const tc = document.createElement("canvas");
      tc.width = ATLAS_COLS * THUMB;
      tc.height = Math.ceil(PHOTOS / ATLAS_COLS) * THUMB;
      const tctx = tc.getContext("2d");
      if (tctx) {
        tctx.imageSmoothingQuality = "high";
        for (let k = 0; k < PHOTOS; k++) {
          const src = crop(k);
          tctx.drawImage(img, src.x, src.y, src.s, src.s, (k % ATLAS_COLS) * THUMB, Math.floor(k / ATLAS_COLS) * THUMB, THUMB, THUMB);
        }
        thumbs = tc;
      }
      schedule();
    };
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        img.src = small ? atlasSmall : atlasLarge;
      },
      { rootMargin: "150% 0px" },
    );
    if (!still) near.observe(section);

    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || counted || counting) return;
        if (reduceMotion) finishCount();
        else {
          counting = true;
          countStart = performance.now();
        }
        schedule();
      },
      { threshold: 0.35 },
    );
    io.observe(stage);

    // 무대가 화면에 있을 때만 다시 그린다
    const onScroll = () => {
      const r = section.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) schedule();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(() => {
      layout();
      schedule();
    });
    ro.observe(stage);
    layout();
    schedule();

    return () => {
      cancelAnimationFrame(raf);
      img.onload = null;
      near.disconnect();
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, [DIM, LIT, CHIP_BG, CHIP_TEXT, stillOnReducedMotion, TOTAL, LABELS, PHOTOS, atlasSmall, atlasLarge]);

  return (
    <section
      {...sectionAttrs}
      ref={sectionRef}
      className={styles.dotsSection}
      aria-label={`${lead} ${TOTAL.toLocaleString("ko-KR")}건 이상`}
    >
      <div ref={stageRef} className={styles.dotStage}>
        <canvas ref={canvasRef} className={styles.dotCanvas} aria-hidden="true" />
        <div ref={textRef} className={styles.dotText}>
          <p className={styles.label}>{"// 누적 시공"}</p>
          <p className={styles.lead}>{lead}</p>
          <p className={styles.tally} aria-hidden="true">
            <span ref={tallyRef}>0</span>
            <span ref={plusRef} className={styles.plus} style={{ opacity: 0 }}>
              +
            </span>
            <span className={styles.unit}>건</span>
          </p>
        </div>
        <p ref={legendRef} className={`${styles.legend} ${styles.dotLegend}`}>
          <i aria-hidden="true" />점 하나 = 시공 1건
        </p>
        <p ref={captionRef} className={styles.dotCaption} style={{ opacity: 0 }}>
          <span className={styles.plus}>&gt;_</span> {caption}
        </p>
      </div>
    </section>
  );
}
