/*
 * /golillaupper 첫 화면 사진 벽 아틀라스(public/images/golillaupper/atlas-3072.webp, atlas-2048.webp)를
 * 다시 만드는 스니펫. 사진을 더하거나 지역 이름표를 고칠 때만 쓴다. (gisal 의 scripts/hero-atlas.browser.js 와 같은 방식)
 *
 * 1. 개발 서버에 잠시 app/api/dev-atlas/route.ts 를 만든다 (커밋하지 말고 쓰고 나서 지운다):
 *      import { writeFile } from "node:fs/promises";
 *      export async function POST(req: Request) {
 *        if (process.env.NODE_ENV !== "development") return new Response("not found", { status: 404 });
 *        const name = new URL(req.url).searchParams.get("name") ?? "";
 *        if (!/^atlas-(2048|3072)\.webp$/.test(name)) return new Response("bad name", { status: 400 });
 *        await writeFile(`public/images/golillaupper/${name}`, Buffer.from(await req.arrayBuffer()));
 *        return Response.json({ ok: true });
 *      }
 * 2. 개발 서버 /golillaupper 화면(글꼴이 다 불러와진 뒤) 브라우저 콘솔에서 이 파일 내용을 실행한다.
 *
 * 사진은 lib/case-data.tsx 의 상부장 처짐 사례 before 사진(+ 상부장인 싱크대 수리 사례)이다.
 * 칸 배치(8열 6줄, 칸 384×336, 사진 363×272)는 app/golillaupper/hero/HeroWall.tsx 의 셰이더와 맞물려 있다.
 * 화면에서는 번호가 1~5 차이 나면 이웃 칸이라, 같은 지역 사진은 6칸 이상 떨어뜨려 두었다.
 */
(async () => {
  const PHOTOS = [
    ["125", "서울 잠실"], ["079", "서울 송파구"], ["122", "인천 계양구"], ["088", "서울 구로구"],
    ["084", "서울 용산"], ["054", "경기 김포"], ["025", "인천 당하동"], ["030", "서울 마포구"],
    ["038", "서울 화곡동"], ["052", "인천 부평"], ["028", "서울 은평구"], ["120", "경기 부천"],
    ["087", "인천 계양구"], ["065", "서울 홍제동"], ["071", "서울 여의도"], ["074", "서울 신림동"],
    ["117", "인천 검암동"], ["042", "인천 검단"], ["027", "인천"], ["113", "인천 석남동"],
    ["002", "경기 부천"], ["036", "서울 화곡동"], ["037", "서울 사당동"], ["016", "인천 서구"],
    ["075", "서울 신림동"], ["046", "서울 상암동"], ["107", "인천 계양구"], ["096", "서울 마포구"],
    ["109", "서울 효창동"], ["001", "인천 서구"], ["093", "서울 사당동"], ["066", "서울 신림동"],
    ["035", "경기 광명"], ["123", "서울 여의도"], ["089", "서울 용산"], ["041", "인천 부평"],
    ["040", "경기 부천"], ["050", "경기 일산"], ["058", "서울 목동"], ["105", "서울 구로구"],
    ["097", "서울 신림동"], ["029", "서울 마포구"],
  ];
  // gisal(칸 512×448)의 3/4 크기로 같은 비율을 유지한다
  const K = 0.75;
  const W = 3072, H = 2016, COLS = 8, CELL_W = 512 * K, CELL_H = 448 * K, PAD = 14 * K;
  const PHOTO_W = CELL_W - PAD * 2, PHOTO_H = Math.round((PHOTO_W * 3) / 4);

  const root = document.querySelector("main")?.parentElement ?? document.body;
  const css = getComputedStyle(root);
  const sans = css.getPropertyValue("--sans").trim();
  const mono = css.getPropertyValue("--mono").trim();
  await document.fonts.load(`600 ${22 * K}px ${sans}`, PHOTOS.map((p) => p[1]).join(""));
  await document.fonts.load(`600 ${20 * K}px ${mono}`, ">_");

  const images = await Promise.all(
    PHOTOS.map(
      ([id]) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = `/images/cases/case-${id}-before.jpg`;
        }),
    ),
  );

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  ctx.fillStyle = "#0f0d0b";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  PHOTOS.forEach(([, label], i) => {
    const x = (i % COLS) * CELL_W + PAD;
    const y = Math.floor(i / COLS) * CELL_H + PAD;
    const img = images[i];
    ctx.save();
    roundRect(x, y, PHOTO_W, PHOTO_H, 16 * K);
    ctx.clip();
    ctx.fillStyle = "#221e1a";
    ctx.fillRect(x, y, PHOTO_W, PHOTO_H);
    const s = Math.max(PHOTO_W / img.naturalWidth, PHOTO_H / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, x + (PHOTO_W - w) / 2, y + (PHOTO_H - h) / 2, w, h);
    ctx.restore();
    const base = y + PHOTO_H + 36 * K;
    ctx.font = `600 ${20 * K}px ${mono}`;
    ctx.fillStyle = "#e8571a";
    ctx.fillText(">_", x + 2, base);
    const promptW = ctx.measureText(">_").width;
    ctx.font = `600 ${22 * K}px ${sans}`;
    ctx.fillStyle = "rgba(246, 242, 234, 0.74)";
    ctx.fillText(label, x + 2 + promptW + 8 * K, base);
  });

  const small = document.createElement("canvas");
  small.width = 2048;
  small.height = 1344;
  const sctx = small.getContext("2d");
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(canvas, 0, 0, small.width, small.height);

  for (const [c, name] of [[canvas, "atlas-3072.webp"], [small, "atlas-2048.webp"]]) {
    const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.8));
    const res = await fetch(`/api/dev-atlas?name=${name}`, { method: "POST", body: blob });
    console.log(name, blob.size, await res.json());
  }
})();
