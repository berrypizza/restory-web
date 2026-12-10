"use client";

import { useEffect, useRef } from "react";
import styles from "./hero.module.css";

// gisal.co.kr 첫 화면 사진 벽(app/components/HeroWall.tsx)을 옮겨 왔다.
// 배경에 도는 리스토리 상부장 수리 before 사진 42장은 지역 이름표까지 넣어 한 장(아틀라스, 8열)으로 미리 만들어 둔다.
// 휴대폰은 2048px, 큰 화면은 3072px 판을 받는다. 다시 만드는 법은 scripts/golillaupper-atlas.browser.js 참고.
const COUNT = 42;
const SMALL_SCREEN = "(max-width: 768px)";
const ATLAS_SMALL = "/images/golillaupper/atlas-2048.webp";
const ATLAS_LARGE = "/images/golillaupper/atlas-3072.webp";

// 칸 좌표의 기준 크기 (2048 판도 비율이 같아서 그대로 쓴다)
const ATLAS_W = 3072;
const ATLAS_H = 2016;
const COLS = 8;
const CELL_W = 384;
const CELL_H = 336;
const DRIFT = 0.03; // 초당 카드 몇 칸 흐를지
const FADE_IN = 0.35; // 사진이 밝아지는 데 걸리는 초
// 처음 들어오면 한 바퀴(42칸)를 빠르게 돌다가 천천히 멈추며 평소 흐름으로 이어진다
const INTRO_CELLS = COUNT;
const INTRO_SECONDS = 3.6;

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// 화면 픽셀마다 원통 안쪽 벽의 좌표를 구해서 카드 격자를 그린다.
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uOffset;
uniform float uTanX;
uniform float uCellAng;
uniform float uFade;
uniform float uRowStep;

const vec3 INK = vec3(0.0588, 0.0510, 0.0431);
const float COLS = ${COLS.toFixed(1)};
const float COUNT = ${COUNT.toFixed(1)};
const vec2 CELL = vec2(${CELL_W.toFixed(1)}, ${CELL_H.toFixed(1)});
const vec2 ATLAS = vec2(${ATLAS_W.toFixed(1)}, ${ATLAS_H.toFixed(1)});
const vec2 SAFE = vec2(10.0 / 512.0, 10.0 / 448.0);

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.x) * uTanX;
  float lon = atan(p.x, 1.0);
  float h = p.y / sqrt(1.0 + p.x * p.x);
  vec2 g = vec2(lon / uCellAng, h / (uCellAng * CELL.y / CELL.x)) + uOffset;
  vec2 id = floor(g);
  vec2 f = fract(g);

  // 같은 사진이 가까이 붙지 않게: 가로 화면은 윗줄과 4칸, 세로 화면은 3칸씩 밀어 배치
  float idx = mod(id.x + id.y * uRowStep, COUNT);
  vec2 slot = vec2(mod(idx, COLS), floor(idx / COLS + 0.001));
  vec2 uv = (slot * CELL + vec2(f.x, 1.0 - f.y) * CELL) / ATLAS;
  vec3 t = texture2D(uTex, uv).rgb;
  t = mix(vec3(dot(t, vec3(0.299, 0.587, 0.114))), t, 0.85);

  // 칸 경계(밉맵이 튀는 곳)는 간격 색으로 덮는다
  float inside = step(SAFE.x, f.x) * step(f.x, 1.0 - SAFE.x)
               * step(SAFE.y, f.y) * step(f.y, 1.0 - SAFE.y);
  vec3 col = mix(INK, t, inside);

  vec2 q = gl_FragCoord.xy / uRes;
  float d = length((q - 0.5) * vec2(1.0, 1.15));
  float vig = 1.0 - smoothstep(0.2, 0.85, d);
  float b = uFade * (0.22 + 0.3 * vig);
  gl_FragColor = vec4(INK + (col - INK) * b, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

async function loadAtlas() {
  const img = new Image();
  img.decoding = "async";
  img.src = window.matchMedia(SMALL_SCREEN).matches ? ATLAS_SMALL : ATLAS_LARGE;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

export default function HeroWall() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const options: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    };
    // 아틀라스가 2의 거듭제곱 크기가 아니라서, 밉맵은 WebGL2에서만 만든다
    const gl2 = canvas.getContext("webgl2", options);
    const gl = (gl2 ?? canvas.getContext("webgl", options)) as WebGLRenderingContext | null;
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const u = {
      res: gl.getUniformLocation(prog, "uRes"),
      offset: gl.getUniformLocation(prog, "uOffset"),
      tanX: gl.getUniformLocation(prog, "uTanX"),
      cellAng: gl.getUniformLocation(prog, "uCellAng"),
      fade: gl.getUniformLocation(prog, "uFade"),
      rowStep: gl.getUniformLocation(prog, "uRowStep"),
      tex: gl.getUniformLocation(prog, "uTex"),
    };
    gl.uniform1i(u.tex, 0);

    const tex = gl.createTexture();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let disposed = false;
    let ready = false;
    let fade = 0;
    let offsetX = 3.4;
    const offsetY = 0.16;
    let velocity = 0;
    let tanX = 1.25;
    let cellAng = 0.4;
    let cellsPerPx = 0.004;
    let rowStep = 4;
    let raf = 0;
    let last = 0;
    let onScreen = true;
    // 인트로 회전에서 아직 남은 칸 수 (0이면 평소 흐름)
    let introT = -1;
    let introLeft = 0;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      // 가로로 넓을수록 더 휘게, 세로 화면은 덜 휘게
      const aspect = rect.width / Math.max(1, rect.height);
      tanX = 0.9 + 0.35 * Math.min(1, Math.max(0, (aspect - 0.6) / 0.7));
      rowStep = aspect < 1 ? 3 : 4;
      // 화면 한가운데 카드 너비(px) 기준으로 칸 크기를 정한다
      const centerCardPx = Math.min(300, Math.max(140, rect.width * 0.185));
      cellAng = (centerCardPx * tanX) / Math.max(1, rect.width / 2);
      cellsPerPx = (2 * tanX) / Math.max(1, rect.width) / cellAng;
      if (!raf) draw();
    };

    const draw = () => {
      gl.uniform2f(u.res, canvas.width, canvas.height);
      gl.uniform2f(u.offset, offsetX + introLeft, offsetY);
      gl.uniform1f(u.tanX, tanX);
      gl.uniform1f(u.cellAng, cellAng);
      gl.uniform1f(u.fade, fade);
      gl.uniform1f(u.rowStep, rowStep);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    // 드래그로 옆으로 돌리기 (세로 스크롤은 그대로 둔다)
    let dragging = false;
    let lastX = 0;
    let lastMove = 0;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      dragging = true;
      // 돌고 있을 때 잡으면 그 자리에서 멈춘다
      offsetX += introLeft;
      introLeft = 0;
      introT = -1;
      lastX = e.clientX;
      lastMove = performance.now();
      velocity = 0;
      wrap.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const dCells = -(e.clientX - lastX) * cellsPerPx;
      const dt = Math.max(0.001, (now - lastMove) / 1000);
      offsetX += dCells;
      velocity = velocity * 0.7 + (dCells / dt) * 0.3;
      lastX = e.clientX;
      lastMove = now;
      if (!raf) draw();
    };
    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (performance.now() - lastMove > 90) velocity = 0;
      if (wrap.hasPointerCapture(e.pointerId)) wrap.releasePointerCapture(e.pointerId);
    };
    wrap.addEventListener("pointerdown", onDown);
    wrap.addEventListener("pointermove", onMove);
    wrap.addEventListener("pointerup", onUp);
    wrap.addEventListener("pointercancel", onUp);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      if (!dragging) {
        offsetX += velocity * dt;
        velocity *= Math.pow(0.03, dt);
        if (Math.abs(velocity) < 0.001) velocity = 0;
        if (!reduceMotion) offsetX -= DRIFT * dt;
      }
      offsetX = ((offsetX % COUNT) + COUNT) % COUNT;
      if (introT >= 0) {
        introT = Math.min(1, introT + dt / INTRO_SECONDS);
        introLeft = INTRO_CELLS * Math.pow(1 - introT, 3);
        if (introT >= 1) introT = -1;
      }
      if (ready && fade < 1) fade = Math.min(1, fade + dt / FADE_IN);
      draw();
    };

    const start = () => {
      if (raf || disposed || !onScreen || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) start();
      else stop();
    });
    io.observe(wrap);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    start();

    loadAtlas().then((atlas) => {
      if (disposed || !atlas) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, atlas);
      if (gl2) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
      if (aniso) {
        const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, max));
      }
      ready = true;
      if (reduceMotion) fade = 1;
      // 화면에 보일 때만 인트로 회전 (뒤로 가기로 중간에 돌아온 경우는 건너뛴다)
      else if (onScreen && !dragging && !document.hidden) {
        introT = 0;
        introLeft = INTRO_CELLS;
      }
      wrap.dataset.ready = "true";
      if (!raf) draw();
    });

    return () => {
      disposed = true;
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      wrap.removeEventListener("pointerdown", onDown);
      wrap.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerup", onUp);
      wrap.removeEventListener("pointercancel", onUp);
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return (
    <>
      {/* 스크립트가 돌기 전부터 사진을 받아 둔다 (head로 올라간다) */}
      <link rel="preload" as="image" href={ATLAS_SMALL} media={SMALL_SCREEN} fetchPriority="high" />
      <link rel="preload" as="image" href={ATLAS_LARGE} media="(min-width: 769px)" fetchPriority="high" />
      <div ref={wrapRef} className={styles.wall} aria-hidden="true">
        <canvas ref={canvasRef} className={styles.canvas} />
      </div>
    </>
  );
}
