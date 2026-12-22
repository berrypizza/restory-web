// 유튜브 영상마다 다른 짧은 주소: www.restorystudio.co.kr/y/<주제>-<올린 월일> (예: /y/upper-0829)
// 주제가 도착할 페이지를 정하므로 새 영상은 여기에 적지 않아도 된다. 적으면 '유입 흐름'에 영상 이름이 나온다.
// 순수 함수만 둔다 (scripts/funnel.test.mjs 가 검사한다).

const TOPICS: Record<string, { label: string; page: string }> = {
  door: { label: "문짝", page: "/kitchen/sink-door" },
  upper: { label: "상부장", page: "/repair/sangbujang" },
  sofa: { label: "소파", page: "/sofa" },
  chair: { label: "의자", page: "/leather/restaurant-chair" },
  table: { label: "테이블", page: "/leather/meeting-table" },
};

const NAMES: Record<string, string> = {
  channel: "채널 프로필 링크",
  "door-1222": "문짝 탈거 ASMR",
  "upper-0829": "할머니 상부장 추락",
  "door-0820": "누구나 몰라서 당하던 문짝",
  "table-0713": "회의실 테이블 가죽",
  "sofa-0705": "소파 꺼짐 복원",
  "chair-0617": "산후조리원 의자",
  "door-0605": "문짝 교체 시공",
  "chair-0527": "식당 붙박이 소파",
  "chair-0526": "당구장 의자",
  "chair-0518": "식당 의자",
  "upper-0518": "상부장 처짐 시공",
};

function split(tag: string) {
  const [head, ...rest] = tag.split("-");
  return { topic: Object.hasOwn(TOPICS, head) ? TOPICS[head] : null, rest: rest.join("-") };
}

/** 짧은 주소 → 도착할 우리 페이지. 모르는 이름이어도 손님은 홈으로 들어오고 그 이름으로 센다. */
export function youtubeLinkTarget(slug: string, incoming = new URLSearchParams()) {
  const tag = slug.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, "").slice(0, 40);
  const params = new URLSearchParams(incoming);
  params.delete("utm_content"); // 유입 흐름은 utm_content 를 먼저 읽는다
  params.set("utm_source", "youtube");
  params.set("utm_medium", "video");
  params.set("utm_campaign", tag);
  return `${split(tag).topic?.page ?? "/"}?${params}`;
}

/** 유입 흐름 화면에 보일 영상 이름 */
export function youtubeName(tag: string) {
  const { topic, rest } = split(tag);
  const name = Object.hasOwn(NAMES, tag) ? NAMES[tag] : topic ? `${topic.label} 영상` : tag;
  const day = /^(\d{2})(\d{2})$/.exec(rest);
  const when = day ? `${Number(day[1])}/${Number(day[2])}` : rest;
  return topic && when ? `${name} (${when})` : name;
}
