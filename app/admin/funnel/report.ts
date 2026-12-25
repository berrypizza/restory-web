import {
  describePage, isSource, PAGE_GROUP_LABEL, PAGE_GROUPS, SOURCE_LABEL, UNKNOWN_PATH, type PageGroup, type SourceKey,
} from "@/lib/funnel";
import { youtubeName } from "@/lib/youtube-links";
import { today } from "../lib/utils";

// ───────── 기간 (한국 날짜) ─────────

export const PERIODS = ["today", "yesterday", "week", "month", "all"] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABEL: Record<Period, string> = { today: "오늘", yesterday: "어제", week: "일주일", month: "한 달", all: "전체" };
export const BEFORE_LABEL: Record<Period, string> = { today: "어제 하루", yesterday: "그제", week: "그 전 7일", month: "그 전 30일", all: "" };

export function addDays(day: string, n: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
export function spanOf(period: Period, now = today()): { from: string; to: string; beforeFrom: string | null; beforeTo: string | null } {
  if (period === "today") return { from: now, to: now, beforeFrom: addDays(now, -1), beforeTo: addDays(now, -1) };
  if (period === "yesterday") return { from: addDays(now, -1), to: addDays(now, -1), beforeFrom: addDays(now, -2), beforeTo: addDays(now, -2) };
  if (period === "week") return { from: addDays(now, -6), to: now, beforeFrom: addDays(now, -13), beforeTo: addDays(now, -7) };
  if (period === "month") return { from: addDays(now, -29), to: now, beforeFrom: addDays(now, -59), beforeTo: addDays(now, -30) };
  return { from: "2026-01-01", to: now, beforeFrom: null, beforeTo: null };
}
export function shortDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}(${"일월화수목금토"[date.getUTCDay()]})`;
}

// ───────── 세기 ─────────

/** 데이터베이스가 돌려주는 한 줄: 들어온 길, 소재, 처음 본 주소, 방문, 상담, 카톡, 전화, 사진 접수 버튼, 접수 저장 */
export type Line = [source: string, tag: string, path: string, visits: number, contacts: number, kakao: number, phone: number, request: number, intake: number];
export type RawReport = { now: Line[]; before: Line[]; first: string | null; live: string | null };

export type Count = { visits: number; contacts: number; kakao: number; phone: number; request: number; intake: number };
const zero = (): Count => ({ visits: 0, contacts: 0, kakao: 0, phone: 0, request: 0, intake: 0 });
function add(sum: Count, line: Line) {
  sum.visits += line[3]; sum.contacts += line[4]; sum.kakao += line[5];
  sum.phone += line[6]; sum.request += line[7]; sum.intake += line[8];
}
function total(lines: Line[], pick: (line: Line) => boolean = () => true) {
  const sum = zero();
  for (const line of lines) if (pick(line)) add(sum, line);
  return sum;
}

export const CHANNELS = ["ad", "naver", "insta", "youtube", "etc"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = { ad: "메타 광고", naver: "네이버", insta: "인스타", youtube: "유튜브", etc: "그 밖" };
const CHANNEL_OF: Partial<Record<SourceKey, Channel>> = { ad_meta: "ad", ad_naver: "naver", naver: "naver", naver_blog: "naver", instagram: "insta", youtube: "youtube" };
export const channelOf = (source: string): Channel => (isSource(source) ? CHANNEL_OF[source] : undefined) ?? "etc";

const TAG_LABEL: Record<string, string> = {
  reel_pov_install: "릴스 · 문짝 설치",
  reel_4years_door: "릴스 · 4년째 문짝",
  b_swollen_door_mz: "카드뉴스 · 물먹은 문짝",
  e2_daily_kitchen_mz: "카드뉴스 · 매일 보는 주방",
  link_in_bio: "프로필 링크",
};
export const tagLabel = (tag: string) => TAG_LABEL[tag] ?? tag;

export type Flow = { from: string; to: string; n: number };
export type Node = Count & { id: string; label: string; was: Count | null };
/** pages: 이 소재·영상으로 와서 처음 본 페이지들 */
export type Part = Count & { label: string; pages: string[] };
export type Row = Count & { id: string; label: string; group: string; parts: Part[] };
export type FunnelView = {
  site: Node; channels: Node[]; pages: Node[]; flows: Flow[]; sources: Row[]; landings: Row[]; unknown: number; quiet: { label: string; visits: number; expected: number } | null;
};

function rowsBy(lines: Line[], key: (line: Line) => { id: string; label: string; group: string; part: string; page?: string }) {
  const map = new Map<string, Row & { byPart: Map<string, Part> }>();
  for (const line of lines) {
    const { id, label, group, part, page } = key(line);
    const row = map.get(id) ?? { id, label, group, parts: [], byPart: new Map(), ...zero() };
    map.set(id, row);
    add(row, line);
    const piece = row.byPart.get(part) ?? { label: part, pages: [], ...zero() };
    row.byPart.set(part, piece);
    add(piece, line);
    if (page && !piece.pages.includes(page)) piece.pages.push(page);
  }
  return [...map.values()].map(({ byPart, ...row }): Row => ({ ...row, parts: [...byPart.values()].sort((a, b) => b.visits - a.visits || b.contacts - a.contacts) }))
    .filter(row => row.visits > 0 || row.contacts > 0)
    .sort((a, b) => b.visits - a.visits || b.contacts - a.contacts);
}

export function buildView(raw: RawReport, compare: boolean): FunnelView {
  const { now, before } = raw;
  const node = (id: string, label: string, pick: (line: Line) => boolean): Node => ({ id, label, ...total(now, pick), was: compare ? total(before, pick) : null });
  const groupOf = new Map<string, PageGroup>();
  for (const line of [...now, ...before]) if (!groupOf.has(line[2])) groupOf.set(line[2], describePage(line[2]).group);

  const channels = CHANNELS.map(id => node(id, CHANNEL_LABEL[id], line => channelOf(line[0]) === id));
  const pages = PAGE_GROUPS.map(id => node(id, PAGE_GROUP_LABEL[id], line => groupOf.get(line[2]) === id));
  const site = node("site", "리스토리 사이트", () => true);
  const flows: Flow[] = [];
  for (const channel of CHANNELS) for (const page of PAGE_GROUPS)
    flows.push({ from: channel, to: page, n: total(now, line => channelOf(line[0]) === channel && groupOf.get(line[2]) === page).visits });
  for (const page of pages) flows.push(
    { from: page.id, to: "left", n: Math.max(0, page.visits - page.contacts) },
    { from: page.id, to: "contact", n: page.contacts },
  );

  const sources = rowsBy(now, ([source, tag, path]) => ({
    id: source, label: isSource(source) ? SOURCE_LABEL[source] : source, group: channelOf(source),
    part: !tag ? "" : source === "youtube" ? youtubeName(tag) : tagLabel(tag), page: describePage(path).label,
  }));
  const landings = rowsBy(now, ([, , path]) => {
    const page = describePage(path);
    return { id: page.label, label: page.label, group: page.group, part: path };
  });

  // 광고를 뺀 평소 비율로 봤을 때 3명은 눌렀어야 하는데 아무도 안 누른 서비스 페이지 (홈·읽을거리는 뺀다)
  const calm = total(now, line => channelOf(line[0]) !== "ad");
  const rate = calm.visits ? calm.contacts / calm.visits : 0;
  const quiet = landings.filter(row => row.contacts === 0 && row.group !== "home")
    .map(row => {
      const visits = total(now, line => channelOf(line[0]) !== "ad" && describePage(line[2]).label === row.label).visits;
      return { label: row.label, visits, expected: Math.round(visits * rate) };
    })
    .filter(row => row.expected >= 3).sort((a, b) => b.expected - a.expected)[0] ?? null;

  return { site, channels, pages, flows, sources, landings, quiet, unknown: total(now, line => line[2] === UNKNOWN_PATH).visits };
}

export const count = (value: number) => value.toLocaleString("ko-KR");
export const percent = (part: number, whole: number) => {
  if (!whole || part > whole) return "";
  const value = (part / whole) * 100;
  return `${value === 0 || value >= 10 ? Math.round(value) : value.toFixed(1)}%`;
};
