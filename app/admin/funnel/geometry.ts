import type { FunnelView } from "./report";

// '어디서 어디로' 그림의 자리 계산. 폭 360 안에 위에서 아래로: 들어온 길 4칸 → 처음 본 페이지 4칸 → 그냥 나감 / 상담 버튼.

export type Box = { x: number; y: number; w: number; h: number };
type Point = { x: number; y: number };
export type Ribbon = { key: string; from: string; to: string; n: number; width: number; d: string; arrow: string; tag: Box | null; pinned: boolean };

const WIDTH = 360, GAP = 8;
const CELL = (WIDTH - GAP * 3) / 4;
const Y1 = 4, H1 = 82, BAND1 = 112;
const Y2 = Y1 + H1 + BAND1, SITE_HEAD = 34, H2 = 74, PAD = 7;
const PAGE_CELL = (WIDTH - PAD * 2 - 6 * 3) / 4;
const SITE_H = SITE_HEAD + H2 + PAD, BAND2 = 96;
const Y3 = Y2 + SITE_H + BAND2, H3 = 108;
const ARROW = 9;

export const HEIGHT = Y3 + H3 + 4;
export const SITE: Box = { x: 0, y: Y2, w: WIDTH, h: SITE_H };
export const channelBox = (i: number): Box => ({ x: i * (CELL + GAP), y: Y1, w: CELL, h: H1 });
export const pageBox = (i: number): Box => ({ x: PAD + i * (PAGE_CELL + 6), y: Y2 + SITE_HEAD, w: PAGE_CELL, h: H2 });
export const LEFT: Box = { x: 0, y: Y3, w: 96, h: H3 };
export const CONTACT: Box = { x: 104, y: Y3, w: 256, h: H3 };
export const goalBox = (i: number): Box => ({ x: CONTACT.x + 8 + i * 82, y: Y3 + 40, w: 76, h: H3 - 48 });

/** 글자 폭 어림: 한글 0.92em, 숫자·영어 0.6em, 빈칸·점 0.3em */
export function textWidth(text: string, size: number) {
  let em = 0;
  for (const ch of text) em += /[가-힣]/.test(ch) ? 0.92 : /[ .,·]/.test(ch) ? 0.32 : /[▲▼]/.test(ch) ? 0.86 : 0.6;
  return em * size;
}
export const fit = (text: string, room: number, max: number, min = 11) =>
  Math.max(min, Math.min(max, Math.floor((room / textWidth(text, 1)) * 2) / 2));

const round = (value: number) => Math.round(value * 10) / 10;
const hit = (a: Box, b: Box, pad = 2) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
function pointAt(a: Point, b: Point, t: number): Point {
  const u = 1 - t, my = (a.y + b.y) / 2;
  const mix = (p0: number, p1: number, p2: number, p3: number) => u ** 3 * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t ** 3 * p3;
  return { x: mix(a.x, a.x, b.x, b.x), y: mix(a.y, my, my, b.y) };
}

export function layoutRibbons(view: FunnelView, selected: string | null): Ribbon[] {
  const boxes: Record<string, Box> = { left: LEFT, contact: CONTACT };
  view.channels.forEach((node, i) => { boxes[node.id] = channelBox(i); });
  view.pages.forEach((node, i) => { boxes[node.id] = pageBox(i); });
  const upper = new Set(view.channels.map(node => node.id));
  const flows = view.flows.filter(flow => flow.n > 0);
  const most = Math.max(1, ...view.channels.map(node => node.visits), ...view.pages.map(node => node.visits));
  const scale = Math.min(7, 54 / most);
  // 사람이 적은 길도 보이게 가장 얇은 띠를 정해 둔다
  const thick = (n: number) => Math.max(2.5, n * scale);

  type Port = { flow: (typeof flows)[number]; a: Point; b: Point; width: number };
  const ports: Port[] = flows.map(flow => ({ flow, width: thick(flow.n), a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }));
  const center = (id: string) => boxes[id].x + boxes[id].w / 2;
  // 한 칸에서 나가고 들어오는 띠를 상대 칸의 왼쪽 → 오른쪽 차례로 붙여 놓아 꼬이지 않게 한다
  const stack = (group: Port[], id: string, end: "a" | "b") => {
    if (!group.length) return;
    const box = boxes[id], other = end === "a" ? "to" : "from";
    group.sort((p, q) => center(p.flow[other]) - center(q.flow[other]));
    const sum = group.reduce((n, port) => n + port.width, 0);
    const space = group.length > 1 ? Math.min(7, Math.max(1.5, (box.w - 14 - sum) / (group.length - 1))) : 0;
    let x = box.x + (box.w - sum - space * (group.length - 1)) / 2;
    for (const port of group) {
      port[end] = { x: x + port.width / 2, y: end === "a" ? box.y + box.h : box.y - (upper.has(port.flow.from) ? SITE_HEAD : 0) };
      x += port.width + space;
    }
  };
  for (const id of Object.keys(boxes)) {
    stack(ports.filter(port => port.flow.from === id), id, "a");
    stack(ports.filter(port => port.flow.to === id), id, "b");
  }

  // 숫자표: 고른 칸이 있으면 그 칸의 길만, 없으면 굵은 길과 상담으로 간 길만
  const lit = (flow: (typeof flows)[number]) => !selected || flow.from === selected || flow.to === selected || selected === "site";
  const inUpper = [...ports].filter(port => upper.has(port.flow.from)).sort((a, b) => b.flow.n - a.flow.n);
  const pinned = new Set((selected && selected !== "site" ? ports.filter(port => lit(port.flow)) : [
    ...inUpper.slice(0, 6), ...ports.filter(port => port.flow.to === "contact"),
  ]).map(port => port.flow));
  const taken: Box[] = [];
  const tags = new Map<(typeof flows)[number], Box>();
  for (const port of [...ports].filter(p => pinned.has(p.flow)).sort((a, b) => b.flow.n - a.flow.n)) {
    const text = `${port.flow.n.toLocaleString("ko-KR")}명`;
    const w = textWidth(text, 13) + 14, h = 22;
    const end = { x: port.b.x, y: port.b.y - ARROW };
    for (const t of [0.5, 0.4, 0.6, 0.32, 0.68, 0.25, 0.75, 0.18, 0.82]) {
      const p = pointAt(port.a, end, t);
      const box = { x: Math.min(WIDTH - w, Math.max(0, p.x - w / 2)), y: p.y - h / 2, w, h };
      if (p.y - h / 2 < port.a.y + 2 || p.y + h / 2 > port.b.y - 2 || taken.some(other => hit(box, other))) continue;
      taken.push(box);
      tags.set(port.flow, box);
      break;
    }
  }

  return ports.sort((a, b) => b.width - a.width).map(({ flow, a, b, width }) => {
    const end = { x: b.x, y: b.y - ARROW }, my = (a.y + end.y) / 2, half = Math.max(5, width / 2 + 3.5);
    return {
      key: `${flow.from}>${flow.to}`, from: flow.from, to: flow.to, n: flow.n, width: round(width),
      d: `M${round(a.x)} ${round(a.y)} C${round(a.x)} ${round(my)} ${round(end.x)} ${round(my)} ${round(end.x)} ${round(end.y)}`,
      arrow: `${round(end.x - half)},${round(end.y)} ${round(end.x + half)},${round(end.y)} ${round(end.x)},${round(b.y)}`,
      tag: tags.get(flow) ?? null, pinned: lit(flow),
    };
  });
}
