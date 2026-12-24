import { findService, services } from "@/lib/consultation-services";
import { looksLikePhoneAttempt, readCustomerName, readPhoneNumber, withoutContact } from "./contact";
import { findArea, isItem, MAX_SYMPTOM_LENGTH, newConversation, type Conversation, type Item, type SkillRequest, type Step } from "./conversation";

/** 오픈빌더 '사진 보내기' 블록이 고객에게 보여 주는 한 번에 보낼 장수 (그 블록 문구를 바꾸면 같이 바꿈) */
const PHOTOS_PER_SEND = 5;

/*
 * 카카오톡 상담 흐름 — 한 번에 하나만 묻고, 모든 답은 버튼으로 고를 수 있게. 챗봇은 접수함에 저장하지 않음.
 *   1/5 원하는 수리(품목) → 2/5 증상 → 3/5 사진 2장(보안 사진 보내기 버튼) → 4/5 지역
 *   → 5/5 요약 카드의 '① 담당자 연결하기'(상담원 연결)를 누르고 ② ‘접수’라고 보냄
 * 카카오는 상담원 연결 버튼을 눌러도 고객이 메시지를 보내기 전에는 담당자 채팅 목록에 띄우지 않음 (2026-12-09 파트너센터에서 확인).
 * 그래서 마지막 한마디는 뺄 수 없음 — 성함·연락처를 달라고 했더니 마지막 카드까지 온 4명 중 3명이 멈춰서 ‘접수’ 한마디로 줄임 (2026-12-24).
 * 그 메시지로 담당자에게 알림이 가고, 위로 챗봇 대화와 사진이 그대로 보임. 성함·연락처는 담당자가 채팅에서 여쭤봄.
 * 사진부터 보내면 품목은 사진을 읽어 채움. 사람과 바로 이야기하려는 고객은 언제든 담당자 채팅으로 이어짐.
 * 고객이 어떤 순서로 말해도(사진 먼저, 지역 먼저) 받은 것은 채우고 빈 칸만 이어서 물어요.
 * 중간 질문(비용·일정 등)에는 한두 줄로 답하고 같은 단계 버튼을 다시 띄워요.
 */

/** block이 있으면 그 블록(사진 보내기 플러그인)을 바로 엶 */
export type Choice = { label: string; message: string; pick: string; block?: string };
/** refresh: 품목·지역·사진을 새로 받음 — 요약 카드는 새 내용으로, 품목 카드는 질문을 다시 보여줌 */
/** quiet: 붙잡지 않는 답 — 카드와 "다음에 할 일" 한 줄을 다시 띄우지 않음 · stopped: 그만두겠다는 고객 — 단계 버튼(지역 고르기 등) 대신 "이어서 상담하기" 하나만 */
/** photos: 채팅창에 다시 띄울 고객 사진 주소 (보안 이미지 플러그인으로 받은 사진) */
/** early: 마지막 단계에서 버튼을 누르기 전에 ‘접수’부터 보냄 — 아직 담당자에게 안 갔다고 알리고 버튼부터 누르게 함 */
export type Reply = { lead?: string; handoff?: boolean; hidePick?: string; refresh?: boolean; quiet?: boolean; stopped?: boolean; photos?: string[]; early?: boolean };
/** primary: 카드 첫 버튼 · button: 상담원 연결 버튼 이름 · call: 전화 걸기 버튼 */
export type StepView = { title: string; text: string; choices: Choice[]; button: string; primary?: Choice; call?: boolean };

/** 오픈빌더 "사진 보내기" 블록 (보안 이미지 플러그인) */
export const PHOTO_BLOCK_ID = "6b102b07e3146b3ebc76c35f";
/**
 * 오픈빌더 "리사 상담 버튼" 블록 — 이 스킬에 연결된 발화 없는 블록.
 * 버튼 글자가 다른 블록(전화번호·상담 접수 등)의 발화와 겹쳐도 그쪽으로 새지 않도록 모든 버튼은 이 블록으로 보냄.
 */
export const CHAT_BLOCK_ID = "6b1030cab4d556da1826f364";
export const PHONE_NUMBER = "1688-2957";
/** 접수 뒤 담당자가 답하는 시간 — 사장님이 정한 시간 (2026-12-09) */
export const CONTACT_WITHIN = "1시간 안에";
const sendPhoto = (label = "📷 사진 보내기"): Choice => ({ label, message: "사진 보내기", pick: "photo:plugin", block: PHOTO_BLOCK_ID });

export const COUNSELOR_LABEL = "리스토리 AI 상담사 리사";
export const COUNSELOR_GREETING = `안녕하세요, ${COUNSELOR_LABEL}예요`;
/** 인사 카드 제목 — 카톡 카드 한 줄(약 20자)에 들어가게 짧게 ("…리사예\n요"처럼 끊기지 않게) */
const GREETING_TITLE = "안녕하세요, AI 상담사 리사예요";

const ITEMS: readonly [Item, string][] = [
  ["doors", "싱크대 문짝"], ["upper", "상부장 처짐"], ["lower", "하부장 밑판"], ["counter", "상판 크랙"],
  ["sofa", "소파 꺼짐"], ["chairs", "의자 천갈이"], ["leather", "가죽 수선"], ["other", "기타 가구"],
];
const AREAS = ["서울", "인천", "경기", "그 외 지역"] as const;
/** 받을 사진 장수 — 전체 한 장 + 가까이 한 장 */
const PHOTOS_NEEDED = 2;
/** 증상 단계 빠른 답장 — 품목마다 흔한 증상 (버튼 이름은 카톡 빠른 답장 한도 안에서 짧게). 없으면 고객이 직접 적음 */
const SYMPTOMS: Record<Item, readonly string[]> = {
  doors: ["물에 불어 부풀었어요", "깨지거나 들떴어요", "색을 바꾸고 싶어요"],
  upper: ["장이 앞으로 처졌어요", "벽에서 벌어졌어요", "문이 잘 안 맞아요"],
  lower: ["밑판이 물에 썩었어요", "바닥이 내려앉았어요", "냄새·곰팡이가 나요"],
  counter: ["상판에 금이 갔어요", "이음새가 벌어졌어요", "모서리가 깨졌어요"],
  sofa: ["앉는 곳이 꺼졌어요", "가죽이 벗겨졌어요", "천을 바꾸고 싶어요"],
  chairs: ["가죽이 찢어졌어요", "방석이 꺼졌어요", "천을 바꾸고 싶어요"],
  leather: ["가죽이 찢어졌어요", "가죽이 벗겨졌어요", "색이 바랬어요"],
  other: [],
};
/** 손상·고장을 말한 말 — 어느 단계에서든 증상으로 받아 둠 (띄어쓰기를 뺀 말에서 찾음) */
const PROBLEM = /부풀|불어|불었|부었|썩|깨졌|깨져|깨진|금이|금갔|갈라|벌어|처졌|처져|처짐|내려앉|주저앉|꺼졌|꺼져|꺼짐|찢어|찢겨|벗겨|들떴|들떠|떨어졌|떨어져|떨어지|흔들|삐걱|곰팡|냄새|녹슬|헐거|기울|휘었|휘어|틀어졌|변색|바랬|바래|부서|파손|구멍|긁혔|긁힌|기스|얼룩|누수|새요|샌다|새는|일어났|뜯어|뜯겨|해졌|닳았|안닫|안열|안맞|고장|빠졌|덜렁|망가/;
/** 바꾸고 싶다는 바람 — 묻는 말이 아닐 때만 증상으로 받음 */
const WISH = /바꾸고싶|바꾸려|교체하고싶|교체하려|새로하고싶|리폼하고싶|색을바꾸|색바꾸|바꿨으면/;
/** 증상 단계에서 증상으로 받지 않는 말 — 맞장구, 나중에 하겠다는 말 */
const NOT_SYMPTOM = /^(?:네|넵|넹|예|응|ㅇㅇ|ㅇㅋ|오케이|좋아요|알겠어요|알겠습니다|감사합니다|고마워요)$|상의|생각해|고민|알아보|나중|다음에|이따|있다가|다녀|퇴근|바빠|바쁘|운전|잠깐|잠시/;

/*
 * 사진 카드에 넣는 짧은 금액 — 사이트에 공개된 금액이 있는 품목만 (자세한 금액은 물어보면 답함).
 * 문짝은 작업 사례(lib/case-data.tsx) 금액, 의자는 식당 의자 랜딩의 "개당 3만원~" 기준.
 */
const SHORT_PRICE: Partial<Record<Exclude<Item, "other">, string>> = {
  counter: "30~50만 원 (부가세 별도)",
  doors: "주방 전체는 대부분 70~100만 원대",
  chairs: "식당·카페 의자 개당 3만 원부터",
};
/** 비용을 물으면 하는 답 — 사이트 품목 목록(cost)보다 숫자가 있는 봇 전용 답을 먼저 씀 */
const PRICE_ANSWER: Partial<Record<Exclude<Item, "other">, string>> = {
  doors: "최근 사례로는 문짝 몇 장이면 10~30만 원대, 주방 전체는 대부분 70~100만 원대였어요. 최종 금액은 문짝 수와 자재를 보고 정해요.",
  chairs: "식당·카페 의자 기준 개당 3만 원부터예요. 수량과 가죽을 바꿀 부분에 따라 달라요.",
};

const OTHER_GUIDE = {
  overview: "어떤 가구든 사진으로 먼저 살펴볼게요.",
  photos: "가구 전체 한 장, 불편한 부분 가까이 한 장이면 충분해요.",
};
// 단계마다 버튼 이름이 달라서(사진 보내기·사진부터 보낼게요·사진 추가) 📷 표시로 가리킴
const HOW_TO_SEND = "아래 📷 버튼을 누르면 앨범에서 바로 골라 보낼 수 있어요.";
// 사진 보내기 버튼(보안 이미지)은 휴대폰에서만 열림 — 말풍선 안내에는 PC 방법도 덧붙임
const HOW_TO_SEND_ANY = `${HOW_TO_SEND}\nPC에서는 아래 파일 버튼으로 보내 주세요.`;

export const itemLabel = (item: Item) => (item === "other" ? "기타 가구" : services[item].label);
/** 고객에게 보여줄 품목 이름 — 목록에 없는 가구는 고객이 말한 이름(예: 식탁) */
export const itemName = (c: Conversation) => (c.service === "other" && c.otherLabel ? c.otherLabel : itemLabel(c.service ?? "other"));

/** 받침 있으면 "으로", 없거나 ㄹ 받침이면 "로" */
function ro(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return "로";
  const final = code % 28;
  return final === 0 || final === 8 ? "로" : "으로";
}
const also = (word: string) => `${word}도`;
/** 받침 있으면 "은", 없으면 "는" */
export function topic(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? `${word}은` : `${word}는`;
}

// 고객이 흔히 쓰는 말·오타 — 사이트와 같은 품목 목록(findService)으로 못 찾을 때만 씀
const ITEM_HINTS: readonly [Item, RegExp][] = [
  // "상판이요"처럼 품목 이름만 말해도 상판으로
  ["counter", /(?:상판|대리석|인조대리석|세라믹).*(?:금이|크랙|균열|갈라|깨|파손)|^(?:싱크대|주방)?상판(?:이요|요|이에요|예요)?$/],
  ["doors", /(?:싱크대|상부장|하부장|주방)(?:의)?문(?!의)/],
  ["upper", /상부장|싱크대(?:위|윗)장/],
  ["lower", /하부장|싱크대.*(?:밑|바닥).*(?:썩|불어|물)|밑판.*(?:썩|불어|부풀|물먹|곰팡|젖)/],
  ["chairs", /의자.*(?:천|가죽|시트|방석|찢|벗겨|해[졌지]|닳)|가죽의자/],
  ["sofa", /소파.*(?:꺼|내려앉|주저앉|푹|가라앉)/],
  // 버튼 이름 "가죽 수선"을 직접 치거나 "가죽 소파가 벗겨졌어요"처럼 가죽이 먼저 나오는 말
  ["leather", /가죽(?:수선|수리|보수|복원|염색)|가죽.*(?:벗겨|갈라|찢|해[졌지]|까[졌지]|일어나|들뜨)|^가죽(?:이요|요|예요)?$/],
];
// 목록에 없는 가구 — 기타 가구로 받고 이름만 남김
const FURNITURE = /(냉장고장|식탁의자|식탁|책상|테이블|침대|옷장|장롱|붙박이장|서랍장|신발장|수납장|화장대|책장|선반|거실장|tv장|티비장|협탁|의자|소파|현관문|중문|문짝)/;

/** 품목마다 고객이 그 품목을 가리킬 때 쓰는 말 */
const OWN_WORD: Partial<Record<Item, RegExp>> = { upper: /상부장/, lower: /하부장|밑판/, counter: /상판/, sofa: /소파/, chairs: /의자/, leather: /가죽/ };
const plainText = (text: string) => text.replace(/씽크/g, "싱크").replace(/쇼파/g, "소파").replace(/금(?:이)?(?:갔|감|가)/g, "금이");
/** 목록에 있는 품목만 (흔한 말·오타 포함) */
const findKnownItem = (text: string): Item | null => {
  const plain = plainText(text);
  const item = findService(plain) ?? ITEM_HINTS.find(([, pattern]) => pattern.test(plain))?.[0] ?? null;
  // "원목 테이블 상판이 갈라졌어요", "옷장 문짝이 떨어졌어요"는 싱크대가 아니라 그 가구 — 기타 가구로
  if (item && KITCHEN.has(item) && NON_KITCHEN.test(plain.replace(/\s+/g, "")) && !/싱크대|주방|부엌/.test(plain)) return null;
  return item;
};
const KITCHEN = new Set<Item>(["doors", "upper", "lower", "counter"]);
const NON_KITCHEN = /식탁|책상|테이블|침대|옷장|장롱|붙박이장|서랍장|신발장|화장대|책장|거실장|tv장|티비장|협탁|현관문|중문/;

function findItem(text: string): { item: Item; label?: string } | null {
  const plain = plainText(text);
  if (/^기타(?:가구|문의)?$/.test(plain)) return { item: "other" };
  const known = findKnownItem(plain);
  if (known) return { item: known };
  const furniture = FURNITURE.exec(plain)?.[1];
  if (furniture) return { item: "other", label: furniture.replace(/^(?:tv|티비)장$/, "TV장") };
  return null;
}

// 동네 이름만 말한 경우(예: 가정동이요) — 가구 부위 같은 말은 빼고, 숫자가 섞인 상세 주소는 받지 않음
const PLACE_ONLY = /^([가-힣]{1,8}(?:\s[가-힣]{1,8})?(?:동|구|시|군|읍|면|리))(?:이요|요|이에요|예요|입니다|에요|쪽이요|쪽|에 살아요|살아요)?$/;
const AREA_WITH_DISTRICT = /^[가-힣]{2,8}(?: (?:[가-힣]{1,7}(?:시|구|군|동|읍|면|리)|(?!근처|부근|지역|쪽|인데|가능)[가-힣]{2,3})){1,2}$/;
// "아하 그렇군요"·"그러면요"·"친구요"·"혹시요"처럼 동·구·시·군·면·리로 끝나는 흔한 말은 동네 이름이 아님
const NOT_PLACE = /(?:다리|머리|소리|유리|거리|자리|모서리|몇시|작동|자동|이동|구동|전동|수동|무리|정리|수리|처리|서랍|가구|도구|입구|문구|친구|식구|누구|아이구|어이구|감동|운동|활동|행동|소동|충동|출동|변동|연동|진동|노동|냉동|우리|요리|관리|(?:렇|겠|었|았|했|시|는|좋|많|크|네)군|(?:으|러|다|라|하|되|시|이|리|거|우|추|르|싸|크|게|해|돼|봐|와|줘|니)면|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)시)$|(?:^|\s)[가-힣][시리군]$|(?:^|\s)[가-힣](?<![중서동남북])구$/;

export function nextStep(c: Conversation): Step {
  if (!c.service) return "item";
  if (!c.symptom) return "symptom";
  if (c.photos < PHOTOS_NEEDED && !c.noPhoto) return "photo";
  if (!c.area) return "area";
  return "send";
}

/** 마지막 카드 요약 — 담당자는 상담원 연결 뒤 이 카드부터 보고 바로 상담함 */
function summary(c: Conversation) {
  return [
    `수리 · ${itemName(c)}`,
    `증상 · ${c.symptom ?? "확인 필요"}`,
    `사진 · ${c.photos ? `${c.photos}장` : "없음"}`,
    `지역 · ${c.areaLabel ?? "확인 필요"}`,
  ].join("\n");
}

/**
 * 마지막 카드의 상담원 연결 버튼 — 누르기만 해서는 담당자 목록에 뜨지 않음.
 * 누르면 다 끝난 줄 알지 않게 '보내기'라고 쓰지 않고, 카드의 ②로 이어지는 ①을 붙임.
 */
const SEND_BUTTON = "① 담당자 연결하기";
/** 버튼을 눌러도 채팅창에는 아무 글도 뜨지 않으므로(2026-12-09 PC 카톡에서 확인) 다음에 할 일 ②를 버튼 바로 위에 둠 */
const SEND_HOW = "① 아래 버튼을 누르고\n② ‘접수’라고 보내 주세요.";

/**
 * 마지막 단계에서 질문에 답한 뒤, 또는 버튼보다 ‘접수’를 먼저 받았을 때 답 아래에 띄우는 짧은 카드.
 * 요약 카드의 버튼은 위로 밀려 올라가 있고, 빠른 답장에는 상담원 연결 버튼을 넣을 수 없어서 카드로 다시 띄움.
 */
export const sendReminder = (early = false) => early
  ? { title: "아직 담당자에게 안 갔어요", text: "① 아래 버튼을 먼저 누르고\n② ‘접수’라고 한 번 더 보내 주세요." }
  : { title: "‘접수’ 한마디만 남았어요", text: SEND_HOW };

export function stepView(step: Step, c: Conversation, greeting: boolean): StepView {
  const help = "상담원과 바로 대화";
  // 사진을 아직 안 받았으면 품목보다 사진을 먼저 받아도 됨 — 사진을 읽어 품목을 채움
  if (step === "item") return {
    title: greeting ? GREETING_TITLE : "1/5 · 어떤 가구를 고칠까요?",
    text: greeting
      ? `다섯 가지만 보내 주시면 담당자가 ${CONTACT_WITHIN} 답드려요.\n① 원하는 수리 ② 증상 ③ 사진 2장\n④ 지역 ⑤ ‘접수’ 한마디\n\n먼저, 어떤 가구를 고칠까요?`
      : c.photos ? "없으면 ‘기타 가구’를 눌러 주세요." : "고를 게 없으면 ‘기타 가구’를 누르거나 사진부터 보내 주세요.",
    primary: c.photos ? undefined : sendPhoto("📷 사진부터 보내기"),
    choices: [
      ...(c.photos ? [] : [sendPhoto("📷 사진부터 보낼게요")]),
      ...ITEMS.map(([key, label]) => ({ label, message: label, pick: `item:${key}` })),
    ],
    button: help,
  };
  if (step === "symptom") {
    const picks = SYMPTOMS[c.service ?? "other"];
    return {
      title: "2/5 · 어떻게 불편하세요?",
      text: picks.length
        ? `${itemName(c)}, 어디가 어떻게 불편한지 알려 주세요.\n아래에서 고르거나 직접 적어 주셔도 돼요.`
        : "어디가 어떻게 불편한지 한 줄로 적어 주세요.\n예) 다리가 흔들려요, 문이 안 닫혀요",
      choices: [
        ...picks.map((label, i) => ({ label, message: label, pick: `symptom:${i}` })),
        { label: "다른 품목이에요", message: "다른 품목이에요", pick: "edit:item" },
      ],
      button: help,
    };
  }
  if (step === "photo") {
    const item = c.service ?? "other";
    const guide = item === "other" ? OTHER_GUIDE : services[item];
    // 1장을 받았으면 한 장만 더 — 받은 1장으로 끝내도 됨
    if (c.photos) return {
      title: "3/5 · 사진 1장만 더 보내 주세요",
      text: `📷 ${guide.photos}\n한 장 더 있으면 담당자가 더 정확하게 봐요.`,
      primary: sendPhoto("📷 1장 더 보내기"),
      choices: [
        sendPhoto("📷 1장 더 보내기"),
        { label: "이 사진만 보낼게요", message: "이 사진만 보낼게요", pick: "photo:skip" },
      ],
      button: help,
    };
    // 버튼 설명은 빼고, 금액은 숫자로 말할 수 있는 품목만 짧게 — 없으면 사진을 보내면 무엇을 받는지 알려 줌
    const paragraphs = [guide.overview, `📷 ${guide.photos}`];
    const price = item === "other" ? undefined : SHORT_PRICE[item];
    paragraphs.push(`💰 ${price ?? "사진으로 예상 비용을 알려드려요."}`);
    return {
      title: "3/5 · 사진 2장을 보내 주세요",
      text: fit(paragraphs),
      primary: sendPhoto(),
      choices: [
        sendPhoto(),
        { label: "사진이 없어요", message: "사진이 없어요", pick: "photo:skip" },
        { label: "다른 품목이에요", message: "다른 품목이에요", pick: "edit:item" },
      ],
      button: help,
    };
  }
  if (step === "area") return {
    title: "4/5 · 어느 지역인가요?",
    text: "방문할 수 있는 곳인지 확인할게요. 동네 이름만 적어 주셔도 돼요.\n예) 인천 서구, 수원 영통",
    choices: AREAS.map(label => ({ label, message: label, pick: `area:${label}` })),
    button: help,
  };
  // 마지막 — 상담원 연결 버튼을 누르고 ‘접수’라고 보내면 그 메시지로 담당자에게 알림이 감 (챗봇에 적은 말은 알림이 가지 않음)
  return {
    title: "5/5 · ‘접수’ 한마디만 남았어요",
    text: [
      // 고객이 먼저 번호를 적었으면 받았다는 것과 어디에 쓰는지를 한 줄로
      c.contact ? `${summary(c)}\n연락처 · 받았어요 (상담·방문 안내용)` : summary(c),
      `담당자가 ${c.photos ? "사진을 보고\n" : ""}${CONTACT_WITHIN} ${c.contact ? "연락드려요." : "이 채팅으로 답드려요."}`,
      SEND_HOW,
    ].join("\n\n"),
    choices: [
      { label: "품목 바꾸기", message: "품목 바꿀게요", pick: "edit:item" },
      { label: "증상 고치기", message: "증상 고칠게요", pick: "edit:symptom" },
      { label: "지역 바꾸기", message: "지역 바꿀게요", pick: "edit:area" },
      sendPhoto("📷 사진 추가"),
    ],
    button: SEND_BUTTON,
    call: true,
  };
}

/** 카톡 카드 설명 400자 제한 — 넘치면 뒤 문단부터 뺌 (문장 중간에서 자르지 않음) */
function fit(paragraphs: string[], limit = 380) {
  const kept = [...paragraphs];
  while (kept.length > 1 && kept.join("\n\n").length > limit) kept.pop();
  return kept.join("\n\n");
}

/** 사진을 먼저 받아 사진 안내 카드를 건너뛸 때 — 품목 설명(상부장은 안전 안내 포함)과 사진 카드와 같은 짧은 비용을 한 번은 보여줌 */
function skippedGuide(c: Conversation) {
  if (!c.service || c.service === "other" || (!c.photos && !c.noPhoto)) return undefined;
  const guide = services[c.service];
  return `${guide.overview}\n💰 ${SHORT_PRICE[c.service] ?? PRICE_ANSWER[c.service] ?? guide.cost}`;
}

/** 정해진 답이 없을 때 — 묻는 말이면 담당자가 답한다고, 사정을 적은 말이면 전해 둔다고 함 (고객이 쓴 말은 담당자 채팅에 그대로 남음) */
/** 묻는 말인지 — "냄새가 나요", "삐딱하게 붙어 있어요"처럼 증상을 말한 문장은 묻는 말로 보지 않음 */
export function isQuestion(utterance: string) {
  const t = utterance.replace(/\s+/g, "");
  if (/[?？]/.test(t)) return true;
  if (/(?:냄새|소리|금|물|곰팡이|녹|자국|티|흠집|기스|얼룩|구멍|틈|열|김)(?:가|이|도)?나요[.!~]*$/.test(t) || /[어아여]있어요[.!~]*$/.test(t)) return false;
  return /나요|까요|되요|돼요|되나|가능|어떻|어떡|뭐|왜|얼마|언제|어디|있어요|있나/.test(t);
}

/**
 * 규칙에 없는 말은 AI가 가른 종류로 정해진 답을 씀 — 맞장구·"나중에 할게요"·다시 찾은 고객
 * (묻는 말이면 쓰지 않고 AI 답이나 fallback으로)
 */
export function replyByKind(kind: string, c: Conversation, utterance: string): Reply | null {
  if (isQuestion(utterance)) return null;
  const text = utterance.replace(/\s+/g, "");
  // "아 됐어요 그냥"은 맞장구가 아니라 그만두는 말, "진행해 주세요"는 나중에가 아님
  // 맞장구는 "네 알겠어요"처럼 정말 맞장구일 때만 — "사장님 바꿔 주세요", "이사 중이라서요"는 아님
  const acknowledging = /^(?:아|음|오|그럼)?(?:네|넵|넹|예|응|좋|괜찮|알겠|알았|감사|고마|ㅇㅋ|오케|ok|그렇|아하|맞아|맞네|ㅎ|ㅋ)/i.test(text.replace(/[.,~…!·]+/g, "")) && !/주세요|해줘|바꿔|진행|할게|이라서|중이|인데|해서/.test(text);
  if (kind === "agree" && acknowledging && !/됐어|됐습니다|안할|필요없|그만|싫/.test(text)) return { lead: "언제든 편하게 물어보세요 🙂" };
  if (kind === "later" && /나중|다음|이따|있다가|다녀와|갔다|와서|하고|보고|퇴근|생각|상의|물어|여쭤|연락드릴|올게|다시|주말|내일|바빠|바쁘|정신없/.test(text)) return { lead: "네, 편하실 때 이 채팅에 다시 말 걸어 주세요 🙂", quiet: true };
  if (kind === "returning") return { lead: "다시 찾아 주셔서 감사해요. 지난 상담이나 작업 이야기는 담당자와 바로 이어서 하실 수 있어요.", handoff: true };
  return null;
}

/** AI가 짚은 화제(예: 문짝 사이즈) — 짧은 명사구만 씀. 단정하는 말이 섞이면 버림 */
function cleanTopic(about: string, utterance = "") {
  // "손잡이 위치 변경 가능"처럼 끝에 붙은 '가능·여부'는 떼고 씀 ("손잡이 위치 변경은 담당자가…")
  const t = about.trim().replace(/[.!?~"'“”]+$/g, "").replace(/\s+/g, " ").replace(/\s?(?:가능\s?여부|가능성|가능|여부)$/, "").trim();
  if (!/^[가-힣0-9A-Za-z ·]{2,14}$/.test(t) || /(?:요|다|까|죠|니|함|음|됨)$/.test(t)) return "";
  // "상판 크랙 수리 상태 문의", "고객 인사 및 상담 시작"처럼 고객이 쓰지 않은 말로 지은 화제는 쓰지 않음
  if (/\s및\s|(?:문의|질문|요청|인사|시작|안내)$/.test(t)) return "";
  const heard = utterance.replace(/\s+/g, "");
  if (heard && !t.split(/[\s·]+/).some(word => word.length >= 2 && heard.includes(word.slice(0, 2)))) return "";
  return /가능(?!\s?여부)|불가|무료|할인|보증|있음|없음|안됨|필요/.test(t) ? "" : t;
}

/** 보증 안내 — 고른 품목에 맞는 것만 ("싱크대 문짝"을 고른 고객에게 상부장 보증을 말하지 않음) */
function warrantyLine(c: Conversation, rest: string) {
  const known = c.service === "doors" ? "PET 문짝은 물에 불어 부푸는 문제를 3년 보증해요."
    : c.service === "upper" ? "상부장 처짐 수리는 3년 보증해요."
    : c.service ? "" : "상부장 처짐 수리는 3년, PET 문짝은 물에 불어 부푸는 문제를 3년 보증해요.";
  if (!known) return rest ? "이 작업의 보증 내용은 담당자가 견적과 함께 안내해 드려요." : "";
  return rest ? `${known} ${rest}` : `${known} `;
}

/** "싱크대 문짝 교체"처럼 고객이 이미 고른 품목 이름인지 — 이걸 화제로 "…는 담당자가 확인해서 알려드려요"라고 하면 우리 일을 되묻는 말로 읽힘 */
export function namesPickedItem(c: Conversation, words: string) {
  const bare = (value: string) => value.replace(/\s+/g, "").replace(/(?:교체|수리|작업|시공|상담|수선|천갈이)$/, "");
  return Boolean(c.service && words.trim() && bare(words) === bare(itemName(c)));
}

export function fallback(c?: Conversation, utterance = "", about = ""): Reply {
  const asking = !utterance || isQuestion(utterance);
  const topicWords = cleanTopic(about, utterance);
  const named = c && namesPickedItem(c, topicWords) ? "" : topicWords;
  // 고치는 일을 물을 때만 "사진을 보고" — "몇 분이 오세요?" 같은 질문은 사진과 상관없음
  const aboutRepair = /수리|교체|고치|고쳐|리폼|천갈이|보수|시공|작업|되나요|돼요|하나요|가능|도되|도돼/.test(utterance.replace(/\s+/g, ""));
  if (asking) return { lead: `${named ? topic(named) : "그건"} 담당자가 ${c?.noPhoto || !aboutRepair ? "확인해서" : "사진을 보고"} 알려드려요.` };
  // 마지막 단계에서는 "전해 둘게요"만 보고 끝난 줄 알지 않게 — ‘접수’를 보내야 담당자가 함께 봄
  if (c && nextStep(c) === "send") return { lead: `${named || "말씀하신 내용"}도 ‘접수’를 보내시면 담당자가 함께 봐요.` };
  return { lead: named ? `${named}도 담당자에게 전해 둘게요.` : "말씀하신 내용은 담당자에게 전해 둘게요." };
}

/**
 * 마지막 단계에서 ‘접수’라고 하는 여러 말 ("네 접수할게요", "접수요 감사합니다")과 다 했다는 말("눌렀어요", "보냈어요").
 * 챗봇이 이 말을 받았다면 아직 담당자에게 안 간 것 — "접수됐나요?"처럼 묻는 말은 아래에서 따로 답함
 */
const SAYS_SEND = /^(?:네|넵|예|그럼|그냥|이제|바로|저|저도)*(?:(?:상담|문의|수리)?(?:접수|젒수|접쑤|점수)(?:요|이요|여|욤|용|할게요|할께요|할게|할래요|해요|해줘|해줘요|해주세요|합니다|하겠습니다|하고싶어요|하고싶은데요|하기|신청|신청할게요|신청합니다|부탁|부탁해요|부탁드려요|부탁드립니다|부탁드릴게요|완료|했어요|했습니다)?(?:감사합니다|감사해요|고맙습니다|고마워요)?|(?:버튼|버튼은|버튼을)?다?(?:눌렀|보냈)(?:어요|습니다|는데요|는데)?)$/;
/** 마지막 단계에서 "어떻게 접수해요?", "뭐라고 보내요?", "버튼이 어디 있어요?"처럼 지금 할 일을 묻는 말 — "어떻게 고쳐요?"·"비용은 어떻게 돼요?"는 걸리지 않게 문장 전체가 맞을 때만 */
const ASKS_HOW = new RegExp([
  "^(?:그럼|그러면|이제|근데|저|혹시|여기에?|그냥)*(?:접수(?:는|를)?)?(?:어떻게|뭐|뭘|뭐를|뭐라고|어디(?:를|로|에)?|어딜)(?:접수)?(?:하|해|눌러|누르|보내|보낼|적|써|쓰)(?:면|야|어|어야|으면)?(?:요|돼요|되요|되나요|될까요|해요|하나요|할까요|나요|까요|죠)$",
  "^(?:그|연결)?버튼(?:이|은|을)?(?:어디|안보|못찾|없)",
  "^(?:그럼|이제|여기에?|그냥)*접수(?:라고)?만?(?:해도|하면|보내면|쓰면|적으면)(?:돼요|되요|되나요|될까요|되죠|되는거죠|끝나요|끝나나요)$",
  "^(?:그럼|이제|여기에?|그냥)*접수라고만?(?:보내요|보내나요|보낼까요|써요|쓰나요|적어요)$",
  "^(?:이제|다음은?|다음엔)(?:뭐|뭘)?(?:요|예요|에요)$",
].join("|"));
const restartCommands = new Set(["처음으로", "처음부터", "시작", "시작하기", "홈", "새상담", "다른품목상담"]);
const greetings = new Set(["안내", "사용안내", "help", "안녕", "안녕하세요", "하이", "문의", "문의가능", "상담", "상담가능",
  "상담접수", "상담신청", "접수", "접수하기", "견적문의", "견적요청", "사진상담", "ㅎㅇ", "하이요", "hi", "hello", "반가워요", "저기요",
  // 오픈빌더 안내 블록(영업시간·전화번호 등)의 "상담 이어가기" 버튼 — 하던 단계 카드를 다시 띄움
  "상담이어가기", "이어서상담", "계속상담"]);

function applyPick(pick: string, c: Conversation): Reply | null {
  const [kind, value = ""] = pick.split(":");
  if (kind === "item" && isItem(value)) {
    if (c.service !== value) c.symptom = null;
    c.service = value;
    c.otherLabel = null;
    return { lead: skippedGuide(c) };
  }
  if (kind === "symptom" && c.service) {
    const label = SYMPTOMS[c.service][Number(value)];
    if (label) {
      c.symptom = label;
      return {};
    }
  }
  if (kind === "area" && (AREAS as readonly string[]).includes(value)) {
    c.area = value === "그 외 지역" ? "other" : "metro";
    c.areaLabel = value;
    return c.area === "other" ? { lead: "그 외 지역도 거리와 작업 내용을 보고 가능하면 찾아가요." } : {};
  }
  if (pick === "photo:skip") {
    c.noPhoto = true;
    return { lead: c.photos ? `좋아요. 보내 주신 ${c.photos}장으로 볼게요.` : "괜찮아요. 사진 없이도 상담할 수 있어요." };
  }
  if (pick === "photo:first") return { lead: `좋아요. ${HOW_TO_SEND_ANY}\n여러 장을 한 번에 골라도 돼요.`, hidePick: "photo:first" };
  // 마지막 단계에서는 담당자 연결 카드를 함께 띄우지 않음 — "아래 버튼"이 두 개가 되어 헷갈림
  if (pick === "photo:more") return { lead: `${HOW_TO_SEND_ANY}\n받는 대로 바로 확인할게요.`, quiet: true };
  // 내용을 고치면 그 단계 카드부터 다시 보여줌
  if (pick === "edit:item") {
    c.service = null;
    c.otherLabel = null;
    c.symptom = null;
    return {};
  }
  if (pick === "edit:symptom") {
    c.symptom = null;
    return {};
  }
  if (pick === "edit:area") {
    c.area = null;
    c.areaLabel = null;
    return {};
  }
  return null;
}

/**
 * 다시 찾아온 고객 — 대화가 비어 있는데(fresh: 30분 지나 상태가 사라진 채 다시 찾아온 고객) 취소·번호 변경·연락 시간을 물으면
 * 지난 대화를 아는 담당자에게 바로 이어 줌. 아직 연락처를 보내기 전이면 연락 약속만 알려 줌
 */
function afterSent(text: string, fresh: boolean): Reply | null {
  const contactWhen = (/언제|몇시|몇분|얼마나|금방|아직|기다/.test(text) && /연락|전화|답장|답변|회신|답(?:이|은)?(?:와|오|주)/.test(text) && !/하면|해도|드리면|걸면/.test(text))
    || /(?:연락|전화|답장|회신)(?:이|은|가|는)?(?:안와|안오|없|못받)/.test(text)
    || /(?:오늘|바로|빨리)(?:안에|중에|중|내로)?(?:연락|전화|답장|회신)(?:가능|되|돼|올까|오나|주시나|주실수|줄수|와요|받을수|받을까)/.test(text);
  if (!fresh) return contactWhen ? { lead: `마지막에 ‘접수’라고 보내 주시면 담당자가 ${CONTACT_WITHIN} 이 채팅으로 답드려요.` } : null;
  if (/(?:접수|예약|상담|신청|방문|견적)(?:을|를|은|는|도|좀|건)?취소|취소.{0,3}(?:접수|예약|상담|신청)/.test(text)) return { lead: "접수 취소는 담당자가 바로 도와드려요.", handoff: true };
  if (/(?:번호|연락처).{0,6}(?:잘못|틀|바꾸|바꿔|바꿀|변경)|다른(?:번호|연락처|전화)/.test(text)) {
    return { lead: "새 번호는 담당자 채팅으로 알려 주세요. 바로 바꿔 드려요.", handoff: true };
  }
  if (contactWhen) return { lead: `‘접수’라고 보내 주셨다면 담당자가 ${CONTACT_WITHIN} 이 채팅으로 답드려요.\n아직 답이 없으면 담당자에게 바로 물어봐 주세요.`, handoff: true };
  return null;
}

export function answerTurn(body: SkillRequest, utterance: string, attachedCount: number, c: Conversation): Reply | null {
  const attached = attachedCount > 0;
  const text = utterance.replace(/\s+/g, "").replace(/[.!?~。！？]+$/, "").toLowerCase();
  const blocks = [body.intent?.name, body.userRequest?.block?.name];

  if (restartCommands.has(text) || /^(?:처음부터|처음으로)(?:다시)?(?:할게요|할께요|할래요|해요|해주세요|시작|시작할게요|갈게요)?$|^다시(?:처음부터|시작)(?:할게요|할께요|할래요|해요|해주세요)?$/.test(text) || blocks.includes("웰컴 블록")) {
    Object.assign(c, newConversation());
    return {};
  }

  const pick = body.action?.clientExtra?.pick;
  if (typeof pick === "string") {
    const picked = applyPick(pick, c);
    if (picked) return picked;
  }

  // 사람을 찾거나 같은 질문 반복에 지쳤으면 바로 넘김
  if (/짜증|귀찮|답답해|답답하|복잡해|복잡하네|같은말|같은답|자꾸.*(?:물어|물으|반복)|말이자꾸|다시묻|답변.*반복|반복.*(?:답변|질문)/.test(text)) {
    return { lead: "번거롭게 해서 죄송해요.", handoff: true };
  }
  if (/^(?:상담직원|상담원|상담사|담당자|직원|사람|사장님|대표님|실장님)$|(?:상담직원|상담원|상담사|담당자|사람|직원|사장님?|대표님?|실장님?)(?:에게|한테|이랑|과|와)?(?:직접)?(?:문의|연결|상담|채팅|통화|얘기|대화|바꿔|말하|말할|말씀|이야기)/.test(text)
    || /(?:상담직원|상담원|상담사|담당자|사람|직원|사장|대표|실장)(?:분|님)?(?:이랑|랑|하고|과|와|한테|에게).{0,8}(?:얘기|이야기|대화|채팅|상담|통화)(?:하고싶|할래|할게|원해|해주|하고파|하면)/.test(text)
    // "상담원 언제 연결돼요?", "사람 좀 바로 연결해 주세요"
    || /(?:상담직원|상담원|상담사|담당자|직원|사장|대표|실장)(?:분|님)?(?:은|이|가|좀|하고|이랑|랑|과|와|한테|에게)?.{0,6}(?:연결|바꿔|넘겨)/.test(text)) {
    // "담당자분이랑 통화하고 싶어요" — 채팅 연결과 함께 바로 걸 수 있는 번호도 알려 줌
    if (/통화|전화/.test(text)) return { lead: `통화를 원하시면 ${PHONE_NUMBER}로 바로 전화하셔도 돼요.`, handoff: true };
    return { handoff: true };
  }
  const fresh = !c.service && !c.photos && !c.noPhoto && !c.area;
  const later = afterSent(text, fresh);
  if (later) return later;
  // "답장이 왜 이렇게 늦어요" — 사과하고 담당자에게 바로 이어 줌
  if ((/(?:답장|답변|답|응답|연락|회신)(?:이|은|가|는)?.{0,6}(?:늦어|늦네|느려|느리|안와|안오)/.test(text) || /(?:답장|답변|응답|회신|연락)(?:이|은|가|는|도)?.{0,4}(?:없어|없네|없나|없음)|(?:보냈|접수했|눌렀|기다렸|기다리|아직|왜).{0,10}답(?:이|은|도)?(?:없|안)/.test(text)) && !/언제|몇시/.test(text)) {
    return { lead: "기다리게 해서 죄송해요.", handoff: true };
  }
  // "그냥 다른 데 알아볼게요" — 붙잡지 않음
  if (/다른(?:데|곳|업체)(?:를|도|에서|좀)?(?:알아볼|알아보|찾아볼|해볼|할게|갈게)/.test(text)) {
    return { lead: "네, 비교해 보시고 편하실 때 다시 말 걸어 주세요 🙂", quiet: true };
  }
  // "그냥 제가 직접 고쳐볼까 싶기도 해요" — 붙잡지 않고, 어려우면 다시 오시라고만
  if (/(?:제가|내가|혼자|직접)(?:직접)?(?:고쳐|수리해|해|갈아|바꿔|붙여|손봐)(?:볼까(?:싶|해|하)|보려(?:고|구)|봐야겠|볼게|볼래|보고싶)/.test(text) && !/[?？]/.test(utterance)) {
    return { lead: "네, 해 보시다가 어려우면 언제든 이 채팅에 다시 말 걸어 주세요 🙂", quiet: true };
  }
  // "이 채팅 계속 열어둬야 해요?"
  if (/(?:채팅|창|카톡|대화)(?:방|창)?(?:을|은)?(?:계속)?(?:열어|켜|띄워)(?:둬|놔|두어|놓아)|(?:채팅|창|대화)(?:방|창)?(?:을|은)?(?:닫아도|나가도|꺼도)/.test(text)) {
    return { lead: "창을 닫으셔도 돼요. 마지막에 ‘접수’라고 보내 주시면 담당자가 이 채팅으로 답드려요." };
  }
  // 그만두겠다는 말에는 붙잡지 않고 언제든 다시 이어갈 수 있다고만 함 (번호까지 남긴 뒤라면 취소는 담당자가 도움)
  if (/^(?:그냥|일단|음|아|아니|그럼|그러면|저는|전|이제|됐어요|됐고)*(?:(?:상담|접수|신청)(?:은|는|을|를)?안(?:할래요|할게요|할께요|해요|할래)|안할래요|안할게요|안할께요|안해요|안할래|됐어요|됐습니다|그만|그만할게요|그만할래요|그만둘게요|취소|취소할게요|취소해주세요|(?:상담|접수|예약|신청)(?:은|을|도|좀)?취소(?:할게요|할께요|할래요|해주세요|해줘요|요|하고싶어요|하겠습니다)?|필요없어요|안해도돼요|안해도될것같아요|안해도될것같네요|안해도될듯(?:해요|요)?|안할것같아요|안할듯(?:해요|요)?|필요없을것같아요|필요없을듯(?:해요|요)?|관둘게요|관둘래요|그만둘래요|다음에할게요|나중에할게요|나중에다시할게요|생각해볼게요|생각좀해볼게요|좀더생각해볼게요)(?:그냥|이제|요)?$/.test(text)) {
    return { lead: "알겠어요. 다시 필요하실 때 언제든 말 걸어 주세요 🙂", quiet: true, stopped: true };
  }

  // 마지막 카드에서 버튼을 누르지 않고 ‘접수’부터 보냄 — 챗봇에 적은 말은 담당자에게 알림이 가지 않으므로 버튼부터 누르게 함
  if (!attached && nextStep(c) === "send" && SAYS_SEND.test(text.replace(/[‘’“”'"]/g, ""))) return { early: true };

  // "버튼 눌렀는데 아무것도 안 떠요" — 눌러도 채팅창에 글이 뜨지 않으므로 이어서 할 일을 알려 줌
  if (!attached && nextStep(c) === "send" && /버튼|눌렀|눌러도|누르면|누르니/.test(text) && /안떠|안뜨|안나와|안나오|아무것도|아무반응|반응이|안돼|안되|안눌|그대로|어떻게|뭐해|뭘해/.test(text)) {
    return { lead: "버튼을 누른 뒤 바로 ‘접수’라고 보내 주시면 돼요 🙂" };
  }
  if (!attached && nextStep(c) === "send" && ASKS_HOW.test(text.replace(/[‘’“”'"]/g, ""))) return { lead: "이 두 가지만 하시면 끝나요 🙂" };
  // "그냥 전화할게요" — 이름이나 증상으로 읽지 않고 걸 수 있는 번호를 바로 알려 줌
  if (!attached && /^(?:네|그냥|그럼|그러면|일단|제가|저|직접|바로|지금)*전화(?:로)?(?:할게|할께|할래|드릴게|드릴께|걸게|걸께|해볼게|하겠)(?:요|습니다)?$/.test(text)) return { lead: `네, ${PHONE_NUMBER}로 바로 전화하셔도 돼요.` };

  // ── 연락처 — 챗봇에 적어도 담당자에게 알림이 가지 않음. 받았다는 것만 기억하고(번호는 담지 않음) 마지막 카드에서 연결 버튼을 누르게 함 ──
  const phone = attached ? null : readPhoneNumber(utterance);
  if (phone) c.contact = true;
  // 마지막 카드에서 자릿수가 모자라거나 남는 번호는 다시 물음
  if (!phone && nextStep(c) === "send" && !attached && looksLikePhoneAttempt(utterance)) {
    return { lead: "번호 자릿수가 맞지 않아요. 다시 한 번 확인해 주세요.\n예) 010-1234-5678" };
  }
  // "번호 남길게요"의 '남길게'를 이름으로 읽지 않게 이름보다 먼저 봄
  if (/^(?:제|내)?(?:번호|전화번호|연락처)(?:남길게요|남길께요|남기기|남길게|드릴게요|남겨도돼요|남겨도되나요)$/.test(text)) {
    return { lead: "번호는 마지막에 ‘접수’와 함께 보내 주시면 돼요 🙂" };
  }
  // 마지막 카드에서 이름만 보내면 ‘접수’와 함께 보내 달라고 함 ("김지수"를 동네 이름이나 증상으로 읽지 않게)
  if (!phone && nextStep(c) === "send" && !attached && !/\d/.test(utterance) && utterance.trim().length <= 12 && readCustomerName(utterance)) {
    return { lead: "성함은 ‘접수’와 함께 보내 주시면 돼요 🙂" };
  }

  if (/다른품목|품목(?:을)?바꿀|품목변경|잘못골랐/.test(text)) return applyPick("edit:item", c);
  if (/지역(?:을)?바꿀|지역변경|지역잘못/.test(text)) return applyPick("edit:area", c);
  if (/사진(?:을)?(?:더|추가)/.test(text) && !attached) return applyPick("photo:more", c);
  // "사진 보낼게요"는 보내는 방법을 바로 알려 줌
  if (!attached && /^(?:네|넵|예|그럼|아|좋아요|알겠어요|오케이|ㅇㅋ|ㅇㅇ)?사진(?:을|은|도)?(?:지금|바로|곧)?(?:보낼게요|보낼께요|보낼게|보낼래요|보낼거예요|보내드릴게요|보내드릴께요|올릴게요|올려드릴게요|첨부할게요|보내려고요)$/.test(text)) {
    return applyPick(c.service ? "photo:more" : "photo:first", c);
  }
  if (/^사진(?:부터|먼저)(?:보낼게요|보낼께요|보낼게|보내도되나요)?$/.test(text)) return applyPick("photo:first", c);
  if (/^(?:그냥|번호없이|번호는됐고)?(?:카톡|카카오톡|채팅)으로만?(?:상담|할게요|할께요|해주세요|해요|얘기)/.test(text)) return { lead: "좋아요. 담당자가 카톡으로 이어서 안내해 드릴게요.", handoff: true };

  // ── 고객이 준 정보는 순서와 상관없이 먼저 채움 ──
  const before = nextStep(c);
  let consumed = false;

  const reportedPhoto = /(?:사진|이미지)(?:은|는|을|를|도)?(?:이미|방금|아까|먼저)?(?:보냈|보냄|보내드렸|올렸|첨부했|전송했|(?:첨부|전송)(?:완료|$))|^첨부했/.test(text);
  if (attached) {
    c.photos = Math.min(c.photos + attachedCount, 99);
    consumed = true;
  } else if (reportedPhoto && !c.photos) {
    c.photos = 1;
    consumed = true;
  }
  // "사진은 이따 보낼게요", "지금 바빠서 나중에 사진 보낼게요" 모두 사진 없이 이어 감 (사진은 나중에 보내도 됨)
  const unavailable = !attached && /사진.{0,8}(?:없|못|어려|나중|이따|힘들)|(?:나중에|이따|있다가|퇴근하고|집에가서).{0,4}사진/.test(text);
  if (unavailable) {
    c.noPhoto = true;
    consumed = true;
  }

  // 품목을 아직 안 정했으면 흔한 말·오타·목록에 없는 가구까지 찾고, 정한 뒤에는 다른 품목을 분명히 말할 때만 바꿈
  // ("식탁도 되나요?"처럼 정한 뒤 묻는 말은 질문으로 답함)
  // 품목을 정한 뒤 다른 품목을 말하면 바꿈 — 단 "상부장도 되나요?"처럼 묻는 말은 질문으로 답함
  // text는 끝의 물음표를 지우므로 물음표는 원문에서 봄 ("…괜찮아요?")
  const asking = /[?？]/.test(utterance) || /나요|까요|되요|돼요|가능|도(?:되|돼|봐|해)/.test(text);
  const instead = /말고|아니고|아니라|대신/.test(text);
  // "상부장 말고 하부장이요"는 뒤에 말한 품목으로
  const spokenPart = instead ? text.split(/말고|아니고|아니라|대신/).pop() ?? text : text;
  const spotted = asking ? null : findKnownItem(spokenPart)
    // "상판이요"처럼 품목 이름만 말해도 그 품목으로
    ?? (instead || /^[가-힣]{1,4}(?:이요|요|이에요|예요|입니다)$/.test(text) ? (Object.entries(OWN_WORD) as [Item, RegExp][]).find(([, word]) => word.test(spokenPart))?.[0] ?? null : null);
  // "상부장 문이 저절로 열려요"처럼 지금 품목 이름이 들어간 증상 말은 품목을 바꾸지 않음 ("상부장 말고 하부장이요"는 바꿈)
  const ownWord = c.service ? OWN_WORD[c.service] : undefined;
  const known = spotted && c.service && spotted !== c.service && ownWord?.test(text) && !instead && !/바꿔|바꿀/.test(text) ? null : spotted;
  // '기타 가구'를 고른 뒤 "식탁 다리가 흔들려요"처럼 가구 이름을 말하면 그 이름으로 받음 (함께 볼 다른 가구로 보지 않음)
  const namedOther = c.service === "other" && !c.otherLabel && !findKnownItem(text) ? FURNITURE.exec(plainText(text))?.[1] : undefined;
  const found: { item: Item; label?: string } | null = !c.service ? findItem(text)
    : known ? { item: known } : /^기타(?:가구|문의)?$/.test(text) ? { item: "other" }
    : namedOther ? { item: "other", label: namedOther.replace(/^(?:tv|티비)장$/, "TV장") } : null;
  const changedFrom = c.service;
  // "의자랑 소파 둘 다요"처럼 여러 가구를 말하면 첫 가구로 진행하고 나머지도 받았다고 알려 줌 (고객이 쓴 말은 담당자 채팅에 그대로 남음)
  const parts = utterance.split(/이랑|랑|하고|그리고|및|,|\/|(?<=[가-힣])[와과]\s|(?<=[었았했])고\s/);
  const partName = (part: string) => FURNITURE.exec(plainText(part).replace(/\s+/g, ""))?.[1] ?? (findKnownItem(part) ? itemLabel(findKnownItem(part) as Item) : null);
  // 품목을 정한 뒤 "식탁하고 의자 6개요"처럼 가구를 더 말해도 받아 둠 (지금 품목과 같은 이름은 뺌)
  // 품목을 정한 뒤에는 "식탁도", "의자랑"처럼 더한다는 말이 있을 때만 다른 가구로 받음 ("가죽 소파 색 바꾸고 싶어요"의 소파는 고칠 대상)
  const adds = /도|랑|하고|그리고|같이|함께|및|,/.test(text);
  const alsoItems = (found || (c.service && !asking && adds)) ? [...new Set((found ? parts.slice(1) : parts).map(partName)
    .filter((name): name is string => typeof name === "string" && name !== (found ? found.label : c.otherLabel) && !(c.service && (itemName(c).includes(name) || OWN_WORD[c.service]?.test(name)))
      // 상부장·하부장의 선반은 장의 한 부분
      && !(name === "선반" && (c.service === "upper" || c.service === "lower" || c.service === "doors"))
      && !(c.service === "leather" && new RegExp(`가죽\\s?${name}`).test(utterance))))] : [];
  const newService = Boolean(found && (found.item !== c.service || (found.label ?? null) !== c.otherLabel));
  // "상부장 안에 그릇이 많은데 괜찮을까요"처럼 지금 품목 이름이 든 걱정·질문은 카드만 다시 띄우지 않고 답함
  const repeatWithWorry = Boolean(found && !newService && /괜찮|어떻|어떡|해야|할까|인데|는데|된대|되나/.test(text));
  const labelBefore = c.otherLabel;
  if (found) {
    c.service = found.item;
    c.otherLabel = found.item === "other" ? (found.label ?? null) : null;
    consumed = true;
  }

  // 단계와 상관없이 지역을 말하면 받아 두고, 지역 단계가 아니었으면 받았다고 한 줄 알려 줌
  const acks: string[] = [];
  const area = findArea(utterance);
  let place: string | null = null;
  if (area) {
    c.area = area.kind;
    // "인천 서구"처럼 짧게 지역만 적었으면 구·동까지 남김 (숫자가 섞인 상세 주소는 남기지 않음)
    const spoken = utterance.trim().replace(/\s+/g, " ").replace(/(?:이요|이에요|예요|입니다|요)$/, "");
    // 뒤에 붙은 말이 시·구·동 이름이거나 "수원 영통"처럼 두세 글자 동네 이름일 때만 함께 남김
    // ("부산인데 가능한가요"는 "부산"만, "서울 근처"는 "서울"만)
    c.areaLabel = spoken.length <= 20 && AREA_WITH_DISTRICT.test(spoken) && spoken.includes(area.label) ? spoken : area.label;
    // 긴 문장 속에 "인천 서구예요"처럼 시·구·동이 붙어 있어도 함께 남김 (번지 같은 상세 주소는 남기지 않음)
    if (area.kind === "metro" && c.areaLabel === area.label) {
      const district = new RegExp(`${area.label}\\s?([가-힣]{1,6}(?:시|구|군|동|읍|면))`).exec(utterance)?.[1];
      if (district && !NOT_PLACE.test(district) && area.label.length + district.length < 20) c.areaLabel = `${area.label} ${district}`;
    }
    place = c.areaLabel;
    consumed = true;
  } else if (!attached && !found && (!c.area || before === "area")) {
    // 목록에 없는 동네 이름(예: 가정동이요)도 받아 둠 — 지역을 이미 받았으면 "홍길동"처럼 동·구로 끝나는 이름으로 덮어쓰지 않음
    const named = PLACE_ONLY.exec(utterance.trim())?.[1];
    if (named && !NOT_PLACE.test(named)) {
      c.area = "unknown";
      c.areaLabel = named;
      place = named;
      consumed = true;
    }
  }
  // 증상 — 증상 단계에서 묻지 않고 적은 말, 또는 어느 단계에서든 "문짝이 물에 불어 부풀었어요"처럼 손상을 말한 문장을 받아 둠
  // (지역·사진·연락처만 보낸 말, 맞장구, 나중에 하겠다는 말은 증상으로 보지 않음. 묻는 말은 가구 이름과 손상이 함께 있을 때만)
  if (found && changedFrom && changedFrom !== c.service) c.symptom = null;
  const questionLike = asking || isQuestion(utterance);
  const describes = !/사진|화질/.test(text) && (questionLike
    ? PROBLEM.test(text) && (Boolean(found) || FURNITURE.test(plainText(text)) || Boolean(c.service && OWN_WORD[c.service]?.test(text)))
    : PROBLEM.test(text) || WISH.test(text));
  const answersStep = before === "symptom" && !questionLike && !place && !unavailable && !(found && text.length <= 8)
    && /[가-힣]{2}/.test(text) && !NOT_SYMPTOM.test(text) && !greetings.has(text);
  // 한 번에 "김지수 010-… 인천 서구 상판에 금이 갔어요"처럼 적으면 연락처와 지역은 빼고 증상만 남김 (이름·번호는 상태에 담지 않음)
  const symptomText = withoutContact(place ? utterance.replace(place, " ") : utterance);
  if (!c.symptom && !attached && /[가-힣]{2}/.test(symptomText) && (answersStep || (describes && symptomText.replace(/\s+/g, "").length >= 4))) {
    c.symptom = symptomText.length > MAX_SYMPTOM_LENGTH ? `${symptomText.slice(0, MAX_SYMPTOM_LENGTH - 1)}…` : symptomText;
    consumed = true;
    if (before === "symptom") acks.push("📝 증상 받아 둘게요.");
  }
  if (phone) consumed = true;
  if (place && before !== "area" && nextStep(c) !== "send") acks.push(`📍 ${place}${ro(place)} 받아 둘게요.`);
  const tail = alsoItems.length ? `${alsoItems.map(also).join(", ")} 함께 적어 둘게요. 담당자가 같이 봐 드려요.` : undefined;
  const say = (lead?: string): Reply => ({ lead: [...acks, lead, tail].filter(Boolean).join("\n") || undefined, refresh: consumed || undefined });
  // 연락처를 적었으면 받았다고만 하고 카드를 다시 띄움 — 아래 "연락처" 질문 답으로 새지 않게
  if (phone) return say(nextStep(c) === "send" ? "번호 확인했어요 👍\n이제 담당자에게 보내기만 하면 돼요." : "📞 연락처 받아 둘게요.");

  // ── 중간 질문에는 한두 줄로 답하고 흐름은 그대로 ──
  const guide = c.service && c.service !== "other" ? services[c.service] : null;
  // 장수는 오픈빌더 '사진 보내기' 블록 안내("한 번에 여러 장(최대 5장)")와 같게 말함
  if (!attached && /사진/.test(text) && /몇장까지|몇개까지|최대|제한|몇장보내|몇장올려|몇장까지/.test(text)) return say(`사진은 한 번에 ${PHOTOS_PER_SEND}장까지 골라 보내실 수 있어요. 두세 장이면 충분해요.`);
  if (!attached && /사진/.test(text) && /여러장|여러개|많이|더보내|추가로/.test(text) && /돼|되|가능|괜찮/.test(text)) {
    return say(`네, 한 번에 ${PHOTOS_PER_SEND}장까지 골라 보내셔도 돼요.`);
  }
  if (/영상|동영상|비디오/.test(text) && /보내|올려|올리|찍|첨부|돼|되|가능/.test(text)) {
    return say("사진으로 보내 주시면 바로 볼 수 있어요. 움직이는 모습을 꼭 보여 주셔야 하면 담당자에게 말씀해 주세요.");
  }
  if ((/소개(?:로|받아|받고|해줘서|해주셔서|받았)|추천(?:받아|받았|받고|으로|해줘서|해주셔서|해주셨|하더라|해서)/.test(text) || /(?:친구|지인|아는분|이웃|동생|언니|누나|형|엄마|어머니|동료)(?:가|이|분이|께서|한테|에게)?.{0,10}(?:괜찮다|좋다|잘한다|잘해|추천|소개)/.test(text)) && !/[?？]/.test(utterance)) {
    return say(/추천/.test(text) && !/소개/.test(text) ? "추천받고 찾아 주셔서 감사해요 🙂" : "소개로 찾아 주셔서 감사해요 🙂");
  }
  // "당근에서 보고 연락했어요", "블로그 보고 왔어요"
  if (!/[?？]/.test(utterance) && /(?:블로그|당근|인스타|유튜브|네이버|검색|광고|홈페이지|후기|리뷰|숨고|카페|지도)(?:에서|을|를|글|영상|으로|로)?(?:보고|봤|찾아|찾았|연락|왔)/.test(text)) {
    return say("찾아 주셔서 감사해요 🙂");
  }
  if (/알아서(?:해|잘|진행)/.test(text)) return say("네, 사진을 보내 주시면 담당자가 보고 알맞게 안내해 드려요.");
  // "아까 보낸 사진 받으셨어요?" — 받은 장수로 답함
  if (!attached && /사진/.test(text) && /받으셨|받았나|받았어요|받으신|갔나요|갔어요|전송됐|도착|보내졌|확인하셨|보셨|봤나|봤어요/.test(text)) {
    return say(c.photos ? `네, 사진 ${c.photos}장 잘 받았어요.` : `아직 받은 사진이 없어요. ${HOW_TO_SEND_ANY}`);
  }
  // "문짝 하나만 바꿔도 돼요?" — 사례 금액(문짝 몇 장이면 10~30만 원대)에 있는 사실
  if (c.service === "doors" && /(?:하나|한개|한짝|한장|두개|두짝|두장|몇개|몇장|몇짝|일부)만/.test(text) && /바꿔|바꿀|교체|해도|되나|돼요|되요|가능/.test(text)) {
    return say("네, 문짝 몇 장만 바꾸셔도 돼요.\n💰 최근 사례로는 문짝 몇 장이면 10~30만 원대였어요.");
  }
  // 처진 상부장에 그릇이 있다는 걱정 — 안전 안내 + 빼 둘지는 담당자가
  if ((c.service === "upper" || /상부장|찬장/.test(text)) && /그릇|접시|식기|물건|짐/.test(text) && /괜찮|많|빼|넣어|둬|두어|놔/.test(text)) {
    return say("처진 상부장은 사용을 멈추고, 장 아래를 피해 주세요. 그릇을 미리 빼 둘지는 담당자가 방문 날짜를 정할 때 알려드려요.");
  }
  // "소파가 커서 문으로 못 나가요" — 사이트 사실: 고객 댁으로 찾아감
  if (/못나가|안나가|못옮|옮기기|옮길수없|가지고가야|가져가야|들고가야|운반/.test(text) && !/사진|서랍/.test(text)) {
    return say("괜찮아요. 리스토리는 고객님 댁으로 찾아가서 직접 보고 고쳐 드려요.");
  }
  // "부모님 댁인데 제가 같이 못 가요"
  if (/(?:같이|함께|직접|제가|저는)(?:못|안)(?:가|있|와|간|봐)|가볼수가없|갈수가없/.test(text) && /댁|집|부모님|어머니|아버지|엄마|아빠|시댁|친정|할머니|할아버지/.test(text)) {
    return say("괜찮아요. 상담은 이 채팅에서 하시면 되고, 방문 때 누가 계실지는 방문 날짜를 정할 때 담당자와 맞춰요.");
  }
  // 문짝 교체가 어떤 작업인지 — 서비스 이름(싱크대 문짝 교체)과 개요(문짝·서랍 앞판만 바꿈)에서만 말함
  if ((c.service === "doors" || /문짝/.test(text)) && /필름|시트지|랩핑|도색|페인트/.test(text) && !/샘플|색상|얼마|비용/.test(text)) {
    return say("싱크대 문짝 교체는 새 문짝으로 바꾸는 작업이에요. 필름이나 도색을 원하시면 담당자가 사진을 보고 함께 안내해 드려요.");
  }
  // 가죽 소품(지갑·가방·옷) — 리스토리는 가구를 고침
  if (/지갑|가방|핸드백|재킷|자켓|점퍼|코트|구두|신발|벨트|차시트|카시트|자동차|차량|운전석/.test(text) && (c.service === "leather" || /가죽/.test(text)) && !/옷장|신발장/.test(text)) {
    if (/차시트|카시트|자동차|차량|운전석/.test(text)) return say("리스토리는 가구 가죽을 고쳐요. 차 시트도 되는지는 담당자가 사진을 보고 알려드려요.");
    return say("리스토리는 가구 가죽을 고쳐요. 지갑·가방 같은 소품도 되는지는 담당자가 사진을 보고 알려드려요.");
  }
  // 번호를 어디에 쓰는지 — 정해 둔 사실만 말함
  if (/개인정보/.test(text) || (/광고|스팸|마케팅|홍보/.test(text) && /(?:문자|전화|연락|메시지|카톡|광고)(?:가|이|도)?(?:와|오|올|보내|받)/.test(text))) {
    return say(`${/개인정보/.test(text) ? "" : "아니요, "}번호는 상담 연락과 방문 일정 안내에만 써요. 번호 없이도 상담할 수 있어요.`);
  }
  // "번호 꼭 남겨야 해요?", "이름은 왜 물어봐요?"
  if (asking && !phone && /(?:번호|연락처|이름|성함).{0,6}(?:꼭|반드시|무조건|필수|없이|왜|안(?:남|적|알려|드려|줘))|(?:꼭|반드시|무조건|왜).{0,6}(?:번호|연락처|이름|성함)/.test(text) && !/담당자|기사|직원|사장/.test(text)) {
    return say("이름과 번호 없이도 상담할 수 있어요. 방문 날짜를 정할 때 담당자가 여쭤봐요.");
  }
  // 상부장이 떨어질 것 같다는 말에는 안전 안내부터 (SYSTEM_PROMPT의 안전 문장과 같음)
  // "안쪽 선반이 내려앉았어요", "상부장 문짝이 떨어졌어요"는 장이 떨어진 게 아님
  if ((c.service === "upper" || /상부장|찬장/.test(text)) && !asking && /떨어졌|떨어져버|무너졌|내려앉았|빠져버렸/.test(text) && !/선반|문짝|문이|손잡이|경첩|받침|칸|서랍|조명/.test(text)) {
    return say("많이 놀라셨겠어요. 떨어진 상부장도 함께 볼게요. 남은 상부장은 사용을 멈추고, 장 아래를 피해 주세요.");
  }
  if ((c.service === "upper" || /상부장|찬장/.test(text)) && !asking && /벌어졌|벌어져|틈이.{0,4}(?:생겼|커졌|벌어)/.test(text) && !/문짝|문이|문사이|문틈|서랍|선반|상판/.test(text)) {
    return say("벌어진 곳도 함께 볼게요. 떨어질 수 있으니 상부장 사용을 멈추고, 장 아래를 피해 주세요.");
  }
  if ((c.service === "upper" || /상부장|찬장/.test(text)) && (/떨어질|떨어지려|무너질|쏟아질|내려앉을|빠질것|덜렁|흔들거|헐거|기울/.test(text) || /벽(?:에서|이랑|과|사이)?.{0,6}(?:벌어|틈|들떠|떠있|떨어져)/.test(text))) {
    return say("떨어질 것 같으면 상부장 사용을 멈추고, 장 아래를 피해 주세요.");
  }
  // "버리고 새로 살까 고민이에요" — 고쳐 쓰는 비용을 먼저 알려 준다는 사실만 말함
  if (/새로(?:살|사|구매|장만)|버리고|버릴까|버려야/.test(text) && /고민|나을|낫|어떨|어때|할까|해야/.test(text)) {
    return say("사진을 보내 주시면 고쳐 쓰는 비용을 담당자가 알려드려요. 새로 사는 것과 비교해 보고 정하셔도 돼요.");
  }
  if (/(?:담당자|기사|직원|상담사|사장)(?:님)?(?:의|분)?(?:이름|성함)/.test(text)) {
    return say("담당자 이름은 연락드릴 때 함께 알려드려요.");
  }
  // 사이트에 적힌 사실(상호·사무실 지역·부가세 별도·사례 페이지)만 말하고, 정해 두지 않은 조건은 지어내지 않고 담당자에게 넘김
  if (/매장|쇼룸|전시장|공방|사무실(?!의자|책상|가구|소파|테이블|용)|어디(?:에)?있는(?:회사|업체|곳)|(?:회사|업체|리스토리)(?:가|는|이)?(?:어디|위치)|본사|오프라인|가게(?:가|는|위치|어디)|(?:가서|찾아가서)(?:상담|볼수|보고)/.test(text)) {
    return say("리스토리는 고객님 댁으로 찾아가서 직접 보고 고쳐 드려요. 사무실은 인천 서구에 있고, 상담은 이 채팅에서 바로 할 수 있어요.");
  }
  if (/부가세|vat/.test(text)) return say("안내해 드리는 금액은 부가세 별도예요. 결제 방법은 담당자가 견적과 함께 알려드려요.");
  if (/계약금|예약금|선금|선결제|선입금|착수금/.test(text)) return say("계약금 같은 결제 조건은 담당자가 견적과 함께 알려드려요.");
  if (/계산서|증빙/.test(text)) return say("세금계산서 같은 증빙은 담당자가 견적과 함께 알려드려요.");
  if (/결제|카드(?:로|도|되|돼|가능|사용|결제)|현금영수증|계좌|이체|할부|세금계산서|영수증/.test(text)) return say("결제 방법과 영수증은 담당자가 견적과 함께 알려드려요.");
  if (/할인|이벤트|쿠폰|프로모션|혜택|사은품|적립|협상|네고|에누리|깎/.test(text)) return say("할인이나 금액 조정은 담당자가 견적과 함께 알려드려요.");
  if (/주차|출입(?:등록|증|신고|카드|명단)|(?:방문|차량)등록|경비실/.test(text)) return say("주차나 출입 등록이 필요한 곳이면 방문 날짜를 정할 때 담당자에게 알려 주세요.");
  if (/관리실|관리사무소|이웃(?:동의|에게|한테|들)|동의서|입주민/.test(text)) {
    return say("관리실 신고나 이웃 동의가 필요한지는 아파트마다 달라요. 관리실에 한 번 확인해 보시면 정확해요.");
  }
  if (asking && /엘리베이터|계단(?:으로|이좁|밖에)|높은층/.test(text)) {
    return say("엘리베이터가 없거나 계단이 좁으면 방문 날짜를 정할 때 알려 주세요. 담당자가 미리 맞춰 드려요.");
  }
  if (/전세|월세|세입자|집주인/.test(text)) return say("세입자분도 상담받으실 수 있어요. 작업 전에 집주인과 이야기해 두시면 좋아요.");
  if (!/사진|찍/.test(text) && /짐(?:을)?(?:빼|치워|정리|옮겨)|(?:비워|치워)(?:야|둬|놔|두어)/.test(text)) {
    return say("작업 전에 치워 둘 것은 방문 날짜를 정할 때 담당자가 알려드려요.");
  }
  if (text.length <= 12 && !asking && /고마워|고맙|감사|땡큐|thank/.test(text)) {
    return say("천만에요 🙂 궁금한 게 생기면 언제든 말씀해 주세요.");
  }
  // "너 사람이야?", "실제 직원분 계세요?" — AI라고 밝히고 사람 담당자에게 이어 줌
  if (!/몇/.test(text) && (/(?:사람|로봇|챗봇|봇|ai|기계|자동응답)(?:이야|이에요|예요|이세요|인가요|이니|맞아요|맞나요|맞죠|이지|야|임|이냐)/i.test(text)
    || /(?:^(?:혹시|지금)*|실제|진짜|살아있는)(?:직원|사람|상담사|상담원|상담직원)(?:분|님)?(?:이|은|도|께서)?(?:계세요|계신가요|계시나요|계셔요|있어요|있나요|있으세요)/.test(text)
    || (asking && /(?:진짜|실제|직접)?사람이(?:답하|대답|하는|보내|쓰는|직접(?:답|대답|보내|쓰|하는))|(?:자동|기계|ai|봇)(?:으로|이)?(?:답|대답)/i.test(text)))) {
    return { ...say("저는 리스토리 AI 상담사 리사예요. 사진과 내용을 받아 두면 사람 담당자가 이어서 연락드려요."), handoff: true };
  }
  if (/이시간|밤|새벽|늦게|주말|휴일|일요일/.test(text) && /답장|답변|답이|답해|답을|대답/.test(text)) {
    return say(`네, 리사는 언제든 바로 답해요. 담당자는 ‘접수’를 받으면 ${CONTACT_WITHIN} 이 채팅으로 답드려요.`);
  }
  if (!asking && (/상의|생각해보|생각좀|고민해보|고민좀|알아보고|다시연락|연락드릴게|(?:나중|다음)에(?:할게|연락|다시|올게)|(?:물어보고|여쭤보고|얘기해보고|얘기하고|말해보고|의논하고)(?:올게|다시|연락|할게|말씀)|운전중|운전하고있|(?:이사|외출|출장|여행|회의|근무|수업|병원)(?:하는)?중(?:이라|이에요|이어서|이라서|인데)|밖이라서?(?:요)?$|^(?:지금|제가|요즘|오늘|좀|아)*(?:좀)?바빠서(?:요|그래요|그런데|나중에)?$|(?:이따|있다가|이따가)(?:할게|다시|연락|올게|말씀)|(?:퇴근하고|퇴근후에?|집에가서|들어가서|저녁에|주말에)(?:다시)?(?:올게|할게|연락|말씀|들어올)/.test(text) || (/고민(?:되|이네|이에요|이야|중)|생각중/.test(text) && !/색|자재|디자인|어떤|뭘로|무엇/.test(text)))) {
    // 나중에 하겠다는 말에는 붙잡지 않음 — 카드와 "사진을 보내 주시면" 한 줄을 다시 띄우지 않음
    const deciding = /상의|생각|고민|알아보|물어보|여쭤|의논|얘기해보|얘기하고|말해보/.test(text);
    return { ...say(deciding ? "네, 천천히 정하시고 편하실 때 이 채팅에 다시 말씀해 주세요 🙂" : "네, 편하실 때 이 채팅에 다시 말 걸어 주세요 🙂"), quiet: true };
  }
  // "평일 저녁에도 와 주세요?"는 상담 시간이 아니라 방문 시간 이야기
  if (asking && /저녁|밤|야간|늦게|새벽/.test(text) && /와(?:주|줄|요|도)|오(?:시|세|실|나요)|방문|출장/.test(text) && !/(?:월|화|수|목|금|토|일)요일/.test(text)) {
    return say("방문 시간은 담당자가 연락드릴 때 함께 정해요.");
  }
  // "휴무일이 언제예요?" — 채팅은 언제든, 방문 날은 연락할 때 정함 (방문 날짜 답보다 먼저)
  if (/휴무|쉬는날|정기휴|쉬는요일|문닫는날|쉬시나요|쉬시는날|쉬나요/.test(text) && !/작업중|쉬었다|쉬고/.test(text)) return say("상담은 이 채팅에 언제든 남기실 수 있어요. 방문 날짜는 담당자가 연락드릴 때 함께 정해요.");
  if (/몇시까지|몇시부터|운영시간|영업시간|저녁에도|밤에도|야간|늦게도|새벽/.test(text) || (/(?:주말|휴일|공휴일|토요일|일요일|명절)(?:에도|도|에)/.test(text) && /상담|문의|채팅|카톡|톡|답/.test(text) && !/방문|작업|시공|공사|오시|와주|출장/.test(text))) {
    return say("상담은 이 채팅에 언제든 남기실 수 있어요. 작업 시간대는 방문 날짜를 정할 때 담당자와 맞춰요.");
  }
  if ((asking || /수있어요|수있나/.test(text)) && /바로(?:쓸|사용|써도)|언제부터(?:쓸|사용|써|앉)|앉(?:을수|아도|으면)|사용(?:해도|가능한|할수있)|굳(?:는|어|을)|건조|마르(?:는|면)/.test(text)) {
    return say("작업 뒤 바로 쓸 수 있는지는 작업 내용에 따라 달라요. 담당자가 작업 전에 알려드려요.");
  }
  // "견적"이 들어가도 금액이 아니라 조건을 묻는 말 — 아래 비용 답보다 먼저
  // "생각보다 안 비싸네요", "저렴하네요" — "생각보다 비싸네요"는 위의 부담 답으로 가야 함
  if (!asking && /(?:안|별로안)비싸(?:네|군|다|요|지|구)|비싸지않|(?:저렴|(?<!비)싸)(?:네|군|다|하네|해요|하다|하군)|가격(?:이)?괜찮|합리적이/.test(text) && !/안싸|안저렴/.test(text)) return say("다행이에요 🙂 최종 금액은 담당자가 사진을 보고 알려드려요.");
  if (/견적만|상담만|견적(?:받고|보고|만받고|받아보고|받은|본)(?:나서|난뒤에?|난후에?|뒤에?|후에?|서)?(?:안|결정|생각|정할|정해|진행|할지)|견적(?:을)?(?:먼저)?(?:받아보|받아|보)고(?:결정|생각|정할|진행|할지)|견적(?:받으면|받고|보고)(?:꼭|무조건|반드시|바로)|계약(?:을)?(?:바로|꼭|무조건|반드시)?(?:해야|하는거|안해도|안하면)|(?:비싸면|부담되면|마음에안들면|맘에안들면|안맞으면)(?:어떡|어떻게|안해도|취소|안할)|부담없이/.test(text)) return say("네, 견적을 보시고 진행할지 정하시면 돼요.");
  if (/다른(?:데|곳|업체)(?:서|에서)?.{0,6}견적|견적(?:을)?비교|다른(?:데|곳|업체)(?:는|은|에서는|서는|보다|랑|이랑|하고)?.{0,8}(?:\d+만|원|싸|싼|비싸|비싼|저렴|라던데|라고|하던데)/.test(text)) return say("다른 곳 견적이 있으면 이 채팅에 보내 주세요. 담당자가 보고 리스토리 견적을 알려드려요.");
  if ((/견적(?:이|은|받는데|나오는데|받으려면)?(?:얼마나|언제|며칠)/.test(text) || /견적(?:을|은|이)?(?:오늘|바로|당일|빨리)|(?:오늘|바로|당일)(?:안에|중에|중)?견적/.test(text)) && !/유효|까지/.test(text)) return say(`마지막에 ‘접수’라고 보내 주시면 담당자가 ${CONTACT_WITHIN} 이 채팅으로 예상 비용을 알려드려요.`);
  // "엄마 대신 상담해도 돼요?" — "천 대신 인조가죽으로 해도 돼요?"는 사람 대신이 아님
  if (/(?:엄마|아빠|부모님|어머니|아버지|시댁|친정|가족|남편|아내|와이프|신랑|딸|아들|친구|지인|동생|언니|오빠|누나|형|할머니|할아버지|집주인|세입자|사장님|분)(?:을|를)?대신|대신(?:해서|상담|문의|신청|접수|연락)|대리(?:로|인)?(?:상담|문의|신청|접수)|(?:엄마|부모님|어머니|아버지|시댁|친정)(?:집|댁)/.test(text) && /상담|문의|신청|접수|해도/.test(text)) return say("네, 대신 상담하셔도 돼요.");
  // "천 대신 인조가죽으로 해도 돼요?" — 원단·소재 고르기는 상담 때
  if ((c.service === "chairs" || c.service === "sofa" || /의자|소파/.test(text)) && /인조가죽|레자|패브릭|원단|천으로|가죽으로|소재/.test(text) && !/색/.test(text) && asking) return say("원단과 소재는 담당자가 상담할 때 함께 안내해 드려요.");
  if (/번호로?전화하면|전화(?:하면|받는|받아)?누가|누가받/.test(text)) return say(`${PHONE_NUMBER}로 전화하시면 리스토리 담당자가 받아요.`);
  // "문짝 아래쪽이 물에 젖어서 일어났어요"는 새는 곳이 아니라 물에 불은 자재
  if (!asking && /젖어서|젖더니|물먹어|물을먹|불어서|불었/.test(text) && /일어났|일어나|부풀|부었|들떴|들떠|벌어/.test(text)) return say("물에 불어 일어난 곳도 함께 볼게요. 부푼 부분이 잘 보이게 사진을 찍어 주세요.");
  if (!asking && /물이?(?:계속)?(?:새|샌|차|고여|떨어|흘러|흐르)|누수|젖어|젖었|축축/.test(text)) return say("물 새는 곳도 함께 볼게요. 새는 곳이 보이게 사진을 찍어 주세요.");
  if (/유효기간|견적.{0,4}(?:언제까지|기한)/.test(text)) return say("견적 유효기간은 담당자가 견적과 함께 알려드려요.");
  if (/견적서|견적(?:을)?(?:문서|서류|메일|이메일|따로)/.test(text)) return say("견적서가 필요하시면 담당자에게 말씀해 주세요. 견적과 함께 안내해 드려요.");
  if (/줄자|자(?:를)?대고|치수.{0,6}(?:재서|재야|적어|같이)/.test(text) && /사진|찍/.test(text)) return say("줄자는 없어도 돼요. 보이는 대로 찍어 주시면 되고, 직접 봐야 하는 부분은 담당자가 방문해서 확인해요.");
  if (!asking && /깨져|깨졌|부서|금이가|갈라|떨어져나|뜯겨/.test(text) && /날카|베일|베였|다칠|다쳤|위험/.test(text)) return say("깨진 곳도 함께 볼게요. 날카로운 곳은 손이 닿지 않게 조심해 주세요.");
  if (/실측|치수(?:를)?(?:재|측정)|(?:사이즈|크기|치수|길이)(?:를|도)?(?:재서|재야|재드|측정|알려드|보내드)|와서(?:봐|보|재)|직접(?:와|봐|보)|방문해서(?:봐|보|재)/.test(text)) {
    return say("사진으로 먼저 예상 비용을 알려드려요. 직접 봐야 하는 부분은 담당자가 방문해서 확인해요.");
  }
  // "견적 비용 따로 있나요?"는 아래 견적 비용 답으로
  if (!/견적(?:비|비용|값|료)/.test(text) && /(?:출장|방문|견적|상담)(?:견적|상담)?(?:은|는|도)?(?:무료|유료|공짜)|(?:출장|방문|견적|상담)(?:견적|상담)?(?:비|비용|료)(?:가|이|은|는|도|따로)?(?:있|받|드|들|무료|유료|얼마)/.test(text)) {
    return say("사진 상담은 이 채팅에서 바로 받으실 수 있어요. 출장비가 드는지는 지역과 작업 내용을 보고 견적에 함께 안내해 드려요.");
  }
  if (/(?:싱크대|씽크대|주방)(?:를|을)?(?:전체|통째|통으로)(?:로)?(?:교체|철거|바꾸|바꿔|시공)|몸통(?:까지|도|을|를)?(?:교체|바꾸|바꿔)/.test(text)) {
    return say("리스토리는 싱크대 몸통을 살려서 문짝·서랍 앞판을 바꾸고 고쳐요. 몸통까지 바꿔야 하는지는 사진을 보고 담당자가 알려드려요.");
  }
  if ((!c.service || c.service === "doors") && /서랍(?:앞판|앞면|문|도)/.test(text) && (/바꾸|바꿀|바꿔|교체|같이|함께/.test(text) || /앞판|앞면/.test(text) && /가능|되|돼/.test(text))) {
    return say("네, 서랍 앞판도 문짝과 함께 바꿀 수 있어요. 개수에 따라 비용이 달라서 담당자가 사진을 보고 알려드려요.");
  }
  if (/샘플|견본/.test(text)) {
    return say(c.service === "doors" ? "여러 색상 샘플이 있어요. 화면과 실제 색이 달라 보일 수 있어서 방문 때 실물 샘플을 보고 고르시면 돼요." : "자재 샘플은 담당자가 상담할 때 함께 안내해 드려요.");
  }
  if (/(?:주방|부엌|공간|자리|싱크대|현관|복도)(?:이|가|은|는)?(?:좀|너무|많이)?(?:좁|작아)/.test(text) && !/소파|의자/.test(text)) {
    return say("공간이 좁아도 작업이 되는지는 담당자가 사진을 보고 알려드려요.");
  }
  if (/(?:집|자리|현장)에?(?:있어야|계셔야|없어도|안계셔도)|부재중|집(?:을)?비워|없을때/.test(text)) {
    return say("방문 때 집에 계셔야 하는지는 방문 날짜를 정할 때 담당자와 맞춰요.");
  }
  // "싱크대에서 냄새가 나요"처럼 증상을 말한 문장은 빼고, 작업 중 먼지·냄새를 묻는 말에만
  // "가죽 냄새가 너무 심해요"는 가구 상태를 말한 것 — '심해·많이'는 작업 이야기와 함께일 때만
  const aboutWork = /작업|공사|시공|수리|교체|천갈이|할때|하면|동안/.test(text);
  const askedDuringWork = /[?？]/.test(utterance) || /나나요|날까요|걱정|작업(?:할때|중|하면)|나면(?:안|곤란|힘들)|안났으면|안나게|없었으면/.test(text) || (aboutWork && /많이|심한|심해|괜찮|생기/.test(text));
  // "밑판 바꾸면 냄새도 없어지나요?"는 작업 중 냄새가 아니라 고친 뒤 결과를 묻는 말
  if (askedDuringWork && !/에서|없어지|없어져|없어질|사라지|사라져|없앨|제거|빠지|빠져/.test(text) && /먼지(?!역)|냄새|소음|시끄럽|가루/.test(text)) return say("먼지·냄새·소음은 작업 내용에 따라 달라요. 담당자가 방문 전에 알려드려요.");
  // "고양이가 긁은 자국도 복원되나요?"는 방문 안내가 아니라 고칠 수 있느냐는 말
  if (asking && !/긁|뜯|자국|흠집|발톱|오줌|소변|냄새|먼지|소음|시끄/.test(text) && /강아지|고양이|반려|애완|아기|아이가|애기/.test(text)) {
    return say("반려동물이나 아이가 있으면 방문 날짜를 정할 때 알려 주세요. 담당자가 미리 맞춰 드려요.");
  }
  if (/(?:기존|떼어낸|뜯어낸|헌|원래|예전)(?:문짝|상판|자재|가구|것|거)?.{0,6}(?:가져가|수거|처리|버려|폐기)|폐기물/.test(text)) {
    return say("떼어 낸 자재 처리는 담당자가 견적과 함께 알려드려요.");
  }
  // "기사님 몇 시에 오세요?"는 누가 오느냐가 아니라 언제 오느냐는 말
  if (/몇시(?:에|쯤)?(?:오|와|방문|도착)|(?:오시는|방문|도착)시간/.test(text) || (asking && /\d{1,2}시(?:이후|넘어서?|이전|전|후|쯤)?(?:에도|에|쯤)?(?:와|오|방문|가능)/.test(text))) return say("방문 시간은 담당자가 연락드릴 때 함께 정해요.");
  if (/몇(?:분|명)/.test(text) && /오시|와주|방문|오나|와요|오세요|나오|작업/.test(text)) return say("오시는 인원은 담당자가 방문 날짜를 정할 때 알려드려요.");
  if (/사장님|대표님|기사님|누가|직원|(?:작업|수리|시공)(?:하시는|하는)분|기술자/.test(text) && /오시|와주|방문|오나|와요|오세요/.test(text)) return say("리스토리 담당자가 직접 찾아가서 보고 고쳐 드려요.");
  // "여자 혼자 있어도 괜찮을까요?" — 정해 둔 사실(방문 시간은 연락할 때 정함)만 말하고 걱정은 담당자에게
  if (/(?:여자|여성|엄마|저|나)(?:혼자|만)(?:있|사|살|집)|혼자(?:사는|살아|사는데|있는데|있어도|있을|계셔도|지내)/.test(text) && (asking || /걱정|무서|불안|괜찮/.test(text))) {
    return say("걱정되시는 부분은 담당자에게 편하게 말씀해 주세요. 방문 시간은 담당자가 연락드릴 때 함께 정해요.");
  }
  if (/회사이름|업체이름|업체명|상호|회사명|무슨업체|어디업체/.test(text)) return say("리스토리 스튜디오예요. 찾아가서 가구를 고치고 리폼하는 곳이에요.");
  // "작업 사진 찍어서 보내주시나요?"는 사례 링크가 아니라 내 작업 사진을 묻는 말
  if (/(?:작업|시공|완성|전후|끝난|끝나고)사진/.test(text) && /찍어|보내주시나|보내주나|보내주실|남겨주시나/.test(text)) return say("작업 전후 사진이 필요하시면 담당자에게 말씀해 주세요.");
  if (!attached && (/후기|리뷰|사례|포트폴리오|작업사진|시공사진|전후사진|믿을만|믿어도|믿을수|신뢰|검증/.test(text) || (asking && /(?:고친|고쳐본|해본|해보신|하신|작업한|작업하신|시공한)적|경험(?:이|은)?(?:있|많)/.test(text)))) {
    return say("작업 사례 사진은 홈페이지에서 볼 수 있어요.\nhttps://www.restorystudio.co.kr/cases");
  }
  // "견적 받고 며칠 안에 작업해요?"는 걸리는 시간이 아니라 언제 하느냐는 말
  if (!/앉|쓸수|써도|사용/.test(text) && /며칠(?:안에|뒤|후|내로|이내|있다가)|언제(?:쯤)?(?:작업|시공|공사)(?:해|하|가능|돼|되|들어)|얼마나기다/.test(text)) return say("작업 날짜는 담당자가 연락드릴 때 함께 정해요.");
  // "얼마나 오래가요?"는 비용·시간 질문이 아니라 보증 이야기로
  if (!/걸려|걸리|기다/.test(text) && /(?:얼마나|몇년)(?:오래)?(?:가요|가나요|쓸|써|사용|버티)|수명|내구성|오래(?:가|쓸|써|버티|사용)/.test(text)) {
    return say(`${warrantyLine(c, "")}얼마나 오래 쓰실 수 있는지는 담당자가 자재와 함께 안내해 드려요.`);
  }
  // "얼마나 걸려요"가 비용 질문으로 잡히지 않도록 시간 질문을 먼저 봄
  if (/소요시간|얼마나걸|몇시간|시간이얼마|작업시간|시공시간|며칠|오래걸|(?:작업|시공|공사)기간|하루(?:에|만에|안에|만)?(?:끝|다되|다돼|완료)|당일(?:에)?(?:끝|완료)|금방끝/.test(text)) {
    return say(`작업 시간은 수리 범위에 따라 달라요. 담당자가 ${c.noPhoto ? "확인하고" : "사진을 보고"} 방문 전에 알려드려요.`);
  }
  // "기존 문짝 버리는 비용 따로예요?", "철거한 문짝은 가져가 주세요?" — 정해 둔 사실이 없으므로 담당자에게
  if (/(?:기존|헌|원래|예전|떼어낸|뜯어낸|철거한|뗀|뜯은)(?:문짝|가구|소파|의자|상판|장|것|거)?(?:은|는|을|를|도)?.{0,6}(?:버리|버려|폐기|수거|처리|가져가)|(?:폐기|수거|처리)(?:비|비용|료)|버리는(?:비용|돈|거)/.test(text)) {
    return say(`${c.service === "doors" ? "기존 문짝" : "기존 가구"} 처리는 담당자가 견적과 함께 알려드려요.`);
  }
  // "견적 비용 따로 있나요?" — 사이트에 정해 둔 사실이 없으므로 단정하지 않음
  if (/견적(?:비|비용|값|료)|견적(?:내는|받는)(?:데)?(?:비용|돈)|견적(?:도|은)?(?:돈|유료|무료)/.test(text)) {
    return say("견적 비용이 따로 있는지는 담당자가 출장비와 함께 알려드려요.");
  }
  if (/출장비|방문비/.test(text)) return say("출장비는 지역과 작업 내용을 보고 견적에 함께 안내해 드려요.");
  // "견적"만 들어간 말(예: 견적 받아보고 연락할게요)은 금액을 물은 게 아니면 비용 답을 하지 않음
  if (/가격|비용|얼마|금액|단가/.test(text) || (/견적/.test(text) && (asking || /^견적|견적(?:좀|을|이|은)?(?:알려|궁금|문의|요청|부탁|주세요|받고싶|받아보고싶|받아볼|받을수|내주|뽑아)/.test(text)))) {
    if (guide && c.service && c.service !== "other") {
      const answer = PRICE_ANSWER[c.service] ?? guide.cost;
      // 숫자로 말할 수 없는 품목은 "달라요"로 끝내지 않고 누가 금액을 알려 주는지까지 말함 (답에 이미 있으면 되풀이하지 않음)
      const swap = ({ counter: "상판", upper: "상부장" } as Partial<Record<Item, string>>)[c.service];
      // 금액 숫자가 없는 품목(상부장)은 같은 말을 되풀이하지 않게 💰 줄을 붙이지 않음
      if (swap && /교체|새로|바꾸|바꿀/.test(text)) return say(`${swap}을 새로 바꾸는 비용은 담당자가 ${c.noPhoto ? "확인하고" : "사진을 보고"} 알려드려요.${/\d/.test(answer) ? `\n💰 ${answer}` : ""}`);
      const next = /\d|(?:비용|금액)을 안내/.test(answer) ? "" : ` 담당자가 ${c.noPhoto ? "내용을 확인하고" : "사진을 보고"} 금액을 알려드려요.`;
      return say(`💰 ${answer}${next}`);
    }
    if (c.service === "other") return say(`${topic(itemName(c))} 담당자가 ${c.noPhoto ? "확인하고" : "사진을 보고"} 예상 비용을 알려드려요.`);
    return say("품목마다 달라요. 어떤 가구인지 고르시면 바로 알려드릴게요.");
  }
  // "토요일 오후에 와 주세요"처럼 원하는 때를 말하면 받았다고 답함 (고객이 쓴 말은 담당자 채팅에 그대로 남음)
  const when = /((?:오늘|내일|모레|이번\s?주|다음\s?주|주말|평일|[월화수목금토일]요일)(?:\s?[월화수목금토일]요일)?(?:\s?(?:오전|오후|저녁|아침|낮|\d{1,2}시(?:\s?반)?))?|\d{1,2}월\s?\d{1,2}일|(?:오전|오후)(?:\s?\d{1,2}시(?:\s?반)?)?)/.exec(utterance)?.[1];
  const visit = /방문|와(?:주|줄|도|요|서)|오(?:시|실|세요|셔|나요|면)|가능|시공|작업|일정|예약|괜찮|좋아요|좋겠|시간(?:이|은|만)?(?:돼|되|있|괜찮|비)/.test(text);
  const onlyWhen = when && text.replace(/(?:에|이요|요|이에요|예요|쯤|정도|으로|로)+$/, "") === when.replace(/\s/g, "");
  // "오늘 바로 와주실 수 있어요?"처럼 끝이 '요'여도 물음표나 '수 있어요'면 묻는 말
  // "주말에만 시간이 돼요"는 묻는 말이 아니라 알려 주는 말
  const statesTime = !/[?？]/.test(utterance) && /(?:만|밖에)(?:시간(?:이)?)?(?:돼요|되요|있어요|가능해요)$/.test(text);
  const askingWhen = !statesTime && (asking || /[?？]/.test(utterance) || /수있어요|실수있|될까|있을까/.test(text));
  if (when && !/사진/.test(text) && (visit || onlyWhen)) {
    return say(askingWhen ? `${when} 방문이 가능한지 담당자가 확인해서 알려드려요.` : `${when} 방문으로 담당자에게 전해 둘게요.`);
  }
  // "주말에 상부장이 떨어졌어요"처럼 사정을 말한 문장은 방문 날짜 질문으로 보지 않음
  if (/언제|일정|예약|가능한날|방문시간|몇시|시간대|빨리|급해/.test(text) || (/오전|오후|주말|토요일|일요일|공휴일|저녁|오늘|내일|평일/.test(text) && visit)) {
    if (/빨리|급해|급한|오늘|내일|당장/.test(text)) return say("담당자가 가장 빠른 방문 날짜를 알려드려요. 원하는 날이 있으면 편하게 적어 주세요.");
    return say("원하는 날을 편하게 적어 주세요. 방문 날짜는 담당자가 연락드릴 때 함께 정해요.");
  }
  if (/방문(?:가능|되|돼|해주|오시|와주)|오시나|와주시나|와주세요|올수있|오실수/.test(text) && !area && !/하자|(?:^|[^a-z])a\/?s|보증|고장|문제가?생기|다시와/.test(text)) {
    return say("네, 서울·인천·경기는 어디든 찾아가요. 방문 날짜는 담당자가 알려드려요.");
  }
  if (/지역|출장|어디까지|와주|오시나|오나요|가능한가요|지방|멀리|먼곳|먼데|가세요|가시나요/.test(text) && (area || /지역|출장|어디까지|지방|멀리|먼곳|먼데/.test(text))) {
    if (area?.kind === "metro") return say(`네, ${area.label}도 찾아가요.`);
    if (area?.kind === "other") return say(`${topic(area.label)} 거리와 작업 내용을 보고 방문 가능 여부를 안내해 드려요.`);
    return say("서울·인천·경기는 어디든 찾아가요. 그 외 지역도 거리와 작업 내용을 보고 안내해요.");
  }
  // "상담 끝난 건가요?" — 지금 어디까지 왔는지 알려 줌
  if (asking && /(?:보낸|남긴|말씀드린|적은|보내드린)(?:내용|거|것|사진|글)?(?:을|를|은|는)?(?:다)?(?:확인|보셨|읽으셨|받으셨|보신)/.test(text)) {
    return say(`보내 주신 내용은 이 채팅에 그대로 남아요. 마지막에 ‘접수’라고 보내 주시면 담당자가 확인하고 ${CONTACT_WITHIN} 답드려요.`);
  }
  if (asking && /(?:상담|접수|신청)(?:이|은|는|가)?(?:다)?(?:끝난|끝났|끝이|완료|된건|됐나|된거|됐어|되었|들어갔)/.test(text)) {
    return say("아직 접수 전이에요. 마지막에 담당자에게 ‘접수’라고 보내 주시면 끝나요.");
  }
  // "리스토리 처음 들어봐요", "뭐 하는 곳이에요?" — 사이트에 적힌 사실로 소개
  if (!asking && /처음(?:으로)?(?:연락|문의|톡|카톡|메시지|말씀)(?:드려|드립|해요|했어요|합니다|하네요|드리네요|이에요|예요|이네요)/.test(text)) return say("연락 주셔서 반가워요. 궁금한 건 편하게 물어보세요 🙂");
  if (/처음(?:들어|듣)|처음(?:보는|봐요|보네)(?:요)?(?:회사|업체|곳|데)|들어본적|(?:뭐|무엇|무슨일)(?:을)?하는(?:곳|데|회사|업체)|어떤(?:곳|회사|업체)(?:이에요|예요|인가요|이죠)/.test(text)) {
    return say("리스토리는 싱크대·소파·의자 같은 가구를 찾아가서 고쳐 드려요. 사례는 홈페이지에 있어요.\nhttps://www.restorystudio.co.kr/cases");
  }
  // "사진은 카톡으로 보내면 되죠?"
  if (/사진/.test(text) && /(?:카톡|카카오톡|채팅|여기|이곳|이채팅)(?:으로|로|에)/.test(text) && /보내|올리/.test(text) && asking) {
    return say(`네, 이 채팅으로 보내 주시면 돼요. ${HOW_TO_SEND_ANY}`);
  }
  if (!asking && /처음(?:이용|써|사용|해봐|이에요|이라|입니다|인데)|처음이(?:에요|라|용)/.test(text)) {
    return say("반가워요 🙂 처음이셔도 어렵지 않아요. 아래 순서대로 하나씩 알려 주시면 돼요.");
  }
  // "좋아요 진행해 주세요", "그럼 부탁드릴게요"
  if (/^(?:네|넵|네네|좋아요|좋습니다|좋네요|괜찮네요|알겠어요|오케이|ㅇㅋ|그럼|그러면|그럼요)*(?:진행|시작)(?:해주세요|해주시면돼요|할게요|해요|부탁드려요|부탁해요|부탁드립니다|하겠습니다|해볼게요)$|^(?:네|넵|네네|좋아요|그럼|그러면)*(?:잘)?부탁(?:드려요|드립니다|드릴게요|해요|합니다)$/.test(text)) {
    return say("좋아요. 아래 순서대로 이어서 도와드릴게요.");
  }
  // "오늘 저녁에 연락 주실 수 있어요?" — 원하는 시간은 받아 두고, 연락 약속은 정해 둔 사실만
  if (/(?:연락|전화)(?:을|좀)?(?:주실|줄수|주세요|주시면|해주실|해주세요|가능|받을수|주시나)/.test(text) && /오늘|내일|모레|저녁|오전|오후|아침|점심|주말|평일|\d{1,2}시/.test(text)) {
    return say("원하시는 시간은 담당자에게 전해 둘게요. 전화가 편하시면 마지막에 ‘접수’와 함께 번호도 적어 주세요.");
  }
  // "아까 상담했던 사람인데요" — 지난 대화는 담당자 채팅에서 이어 봄
  if (!asking && (/(?:아까|전에|예전에|저번에|어제|지난번에?)(?:도)?(?:상담|문의|채팅|연락)(?:했던|한|받은|드린|드렸던|했었던|했는데|했었는데)/.test(text)
    || /(?:저번|전에|예전|작년|재작년|지난번|옛날)(?:에)?(?:도)?(?:리스토리에서|여기서|거기서)?(?:수리|시공|작업|공사|교체|천갈이)(?:를|도)?(?:받|했|맡겼|해주|해줬)/.test(text))) {
    return { ...say("다시 찾아 주셔서 감사해요. 지난 상담이나 작업 이야기는 담당자와 바로 이어서 하실 수 있어요."), handoff: true };
  }
  // "사진 꼭 보내야 해요?" — 없어도 됨 (사진 단계의 '사진 없이' 버튼과 같은 사실)
  if (!unavailable && asking && /사진/.test(text) && /꼭|반드시|무조건|필수|안보내면|안보내도|있어야/.test(text)) {
    return say("아니요, 사진 없이도 상담할 수 있어요. 사진이 있으면 담당자가 더 정확하게 알려드려요.");
  }
  if (!unavailable && /사진/.test(text) && /안찍|잘안나와|잘안나오|흐려|흐리게|흔들려|어두워|어둡게|찍기(?:어려|힘들)|못찍겠/.test(text)) {
    return say("괜찮아요. 조금 흐려도 보내 주시면 담당자가 함께 볼게요. 사진이 어려우시면 없이도 상담할 수 있어요.");
  }
  if (!unavailable && /사진|이미지/.test(text) && /어떤|어떻게|무슨|찍|몇장|보내는법|보내면|보내야/.test(text)) {
    return say(`📷 ${(guide ?? OTHER_GUIDE).photos}\n${HOW_TO_SEND_ANY}`);
  }
  // "오래 앉으면 허리가 아파요" — 몸을 살피겠다고 하지 않고 불편을 받아 줌
  if (!asking && /허리|엉덩이|무릎|골반|어깨|꼬리뼈/.test(text) && /아파|아프|불편|배기|결려|저려/.test(text)) return say(c.service === "sofa" || c.service === "chairs" || /소파|의자|쿠션|방석/.test(text) ? "많이 불편하셨겠어요. 꺼진 곳도 함께 볼게요." : "많이 불편하셨겠어요. 말씀하신 내용도 함께 볼게요.");
  if (!asking && /긁|스크래치|기스/.test(text)) return say("긁힌 곳도 함께 볼게요. 긁힌 부분이 잘 보이게 사진을 찍어 주세요.");
  // "냄비 올렸다가 금 갔어요" — '지금 가요'의 '금 가'는 빼고
  if (!asking && /(?<![지요현상입출세임자방조벌])금(?:이)?(?:갔|가서|가고|간곳|간데|간부분)|실금/.test(text)) return say("금 간 곳도 함께 볼게요. 금 간 부분이 잘 보이게 사진을 찍어 주세요.");
  if (!asking && /변색|변했|바랬|바래졌|누렇|누래|얼룩/.test(text)) return say("색이 변한 곳도 함께 볼게요. 변한 부분이 잘 보이게 사진을 찍어 주세요.");
  if (/색상|색감|색차이|색깔|무슨색|색(?:을|은)?고[르를]|컬러|원목느낌|무늬|색.{0,4}(?:고르|골라|선택)|색.{0,10}(?:맞추|맞출|맞춰|똑같|같게|비슷)/.test(text)) {
    if (c.service === "doors" && /맞추|맞출|맞춰|똑같|같게|비슷/.test(text)) return say("지금 색과 같은 색이 있는지는 담당자가 사진을 보고 알려드려요. 방문 때 실물 샘플을 보고 고르시면 돼요.");
    if (c.service === "doors") return say("여러 색상 샘플이 있어요. 화면과 실제 색이 달라 보일 수 있어서 방문 때 실물 샘플을 보고 고르시면 돼요.");
    // "가죽 소파 색깔 바꿀 수 있어요?"는 부분 수리 색 맞춤이 아니라 색을 바꾸는 일
    if (/바꾸|바꿀|바꿔|변경|다른색|염색|칠하|칠해|도색/.test(text)) return say(`${c.service === "leather" || /가죽/.test(text) ? "가죽 " : ""}색을 바꾸는 작업이 되는지는 담당자가 ${c.noPhoto ? "확인해서" : "사진을 보고"} 알려드려요.`);
    if (/고르|골라|선택|정할/.test(text) && (c.service === "chairs" || c.service === "sofa" || c.service === "leather")) return say("원단과 색은 담당자가 상담할 때 함께 안내해 드려요.");
    return say("부분 교체는 색 차이가 날 수 있어요. 기존 색과 광택에 가장 가까운 자재를 찾아 비교해 드려요.");
  }
  // "의자 4개요"처럼 수량만 알려 주면 받아 둠 (고객이 쓴 말은 담당자 채팅에 그대로 남음) — AI가 "가능해요"로 확답하지 않게 정해진 답으로
  const count = /(\d{1,3}|열\s?(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|스물\s?(?:한|두|세|네|다섯)?|서른|마흔|쉰)\s?(?:개|짝|세트|조|칸|쪽)(?!으로|에|이\s?(?:기울|내려|처지|꺼))/.exec(utterance);
  if (count && !/^한\s?쪽/.test(count[0]) && !/[?？]/.test(utterance) && !/나요|까요|얼마|(?<!정)도(?:되|돼)|가능/.test(text)) {
    const unit = count[0].slice(count[1].length).trim();
    return say(`네, ${/\d/.test(count[1]) ? count[1] + unit : `${count[1]} ${unit}`} 모두 함께 봐 드릴게요. 수량은 담당자에게 전해 둘게요.`);
  }
  // "사진 화질이 안 좋은데 괜찮아요?"
  if (!attached && asking && /사진/.test(text) && /화질|흐릿|흐려|흔들|어두|잘안나|잘안보|각도|멀리|잘못찍/.test(text)) {
    return say("네, 괜찮아요. 보이는 대로 보내 주시면 담당자가 확인해요. 찍기 어려우면 사진 없이도 상담할 수 있어요.");
  }
  // "제 번호로 연락 주시면 돼요" — 카톡으로는 번호가 오지 않으므로 직접 남겨 달라고 함
  if (!readPhoneNumber(utterance) && /(?:제|내|저의|이)?번호로(?:연락|전화|문자)/.test(text)) {
    return say("카톡으로는 번호가 저희에게 오지 않아요. 마지막에 ‘접수’와 함께 번호를 적어 주시면 담당자가 그 번호로 연락드려요.");
  }
  // "비싸네요.." — 붙잡지 않고 견적을 보고 정하면 된다고만
  if (!asking && /^(?:아|음|헐|와|흠|ㅠ+|ㅜ+)*(?:좀|너무|생각보다|꽤|많이)?비싸(?:네요|다|네|요|군요|네용|네ㅠ+|요ㅠ+)?(?:ㅠ+|ㅜ+)?$/.test(text.replace(/[.,~…!]+/g, ""))) {
    return say("가격이 부담되시면 담당자에게 편하게 말씀해 주세요. 견적을 보시고 진행할지 정하시면 돼요.");
  }
  // 전화 상담도 함 — 번호를 남기면 담당자가 전화하고, 급하면 대표번호로 바로 걸 수 있음
  if (/(?:전화번호|대표번호|연락처|번호|직통)(?:가|는|좀|를)?(?:뭐|어떻게|알려|알수|어디|있)/.test(text) && !/^(?:제|내|저의)/.test(text)) {
    return say(`리스토리 대표번호는 ${PHONE_NUMBER}이에요. 바로 전화하셔도 돼요.`);
  }
  if (/전화(?:로)?(?:주세요|주실|줘|해주|부탁|상담|통화|받고|주시|드려도|요청|얘기|이야기|말씀|문의|설명)|통화(?:가능|하고|원해|해주|할수)|콜백/.test(text)) {
    // "전화로 얘기하고 싶어요", "통화하고 싶어요" — 사람과 바로 말하고 싶다는 뜻이라 걸 수 있는 번호부터
    if ((/지금|바로|당장/.test(text) || /하고싶|원해|원합니다|할래|하고파|드리고싶/.test(text)) && /통화|전화/.test(text)) return say(`지금 바로 통화하시려면 ${PHONE_NUMBER}로 전화해 주세요. 마지막에 ‘접수’와 함께 번호를 적어 주시면 담당자가 전화드려요.`);
    return say("네, 담당자가 전화로 안내해 드릴게요. 마지막에 ‘접수’와 함께 번호를 적어 주세요.");
  }
  // 보증 내용은 오픈빌더 '제품 보증기간' 블록에 사장님이 적어 둔 것과 같게
  if (/(?:^|[^a-z])a\/?s(?:$|[^a-z])|애프터|보증|무상수리|사후관리|(?<!직접|같이|그냥|우리가|제가|내가)하자(?!는데|고|길래|면서|해서|니까|던데)|문제가?생기면|고장나면|다시(?:안)?(?:고장|처지|처져|떨어|꺼지|꺼져)|또(?:처지|처져|꺼지|꺼져|떨어)/.test(text)) {
    return say(warrantyLine(c, "다른 작업은 담당자가 견적과 함께 안내해 드려요."));
  }
  if (/주소|전화번호|연락처/.test(text)) {
    return say("상세 주소와 연락처는 담당자가 방문 날짜를 정할 때 여쭤봐요.");
  }

  // ── 정보를 받았으면 확인 한 줄 + 다음 단계 ──
  if (attached || (reportedPhoto && consumed)) {
    if (!c.service) return say("사진 받았어요 👍");
    // 고객이 "사진 보냈어요"라고만 하고 사진이 오지 않았으면 받았다고 단정하지 않음
    if (!attached) return say("보내 주신 사진은 담당자가 확인할게요.");
    if (before === "photo") return say(c.photos >= PHOTOS_NEEDED ? `사진 ${c.photos}장 잘 받았어요 👍` : `사진 ${c.photos}장 받았어요 👍\n불편한 곳을 가까이 찍은 사진 1장만 더 보내 주세요.`);
    return say(c.photos > attachedCount ? `추가 사진도 받았어요 (모두 ${c.photos}장).` : `사진 ${c.photos}장 받았어요.`);
  }
  if (unavailable) return say(/나중|이따|있다가|퇴근|집에가서|들어가서|내일|저녁|주말/.test(text) ? "네, 사진은 편하실 때 이 채팅에 보내 주세요. 그동안 남은 것부터 여쭤볼게요." : "괜찮아요. 사진 없이도 상담할 수 있어요.");
  if (area?.kind === "other") return say(`${area.label}도 거리와 작업 내용을 보고 가능하면 찾아가요.`);
  if (newService && changedFrom === "other" && !labelBefore && c.otherLabel) {
    return say(asking ? `네, ${also(c.otherLabel)} 상담해 드려요.` : `${c.otherLabel}${ro(c.otherLabel)} 적어 둘게요.`);
  }
  if (newService && changedFrom) return say(`품목을 ${itemName(c)}${ro(itemName(c))} 바꿀게요.`);
  if (newService && c.service === "other" && c.otherLabel) return say(`네, ${also(c.otherLabel)} 상담해 드려요 🙂`);
  if (newService) return say(skippedGuide(c) ?? (/[?？]|나요|까요|되요|돼요|주세요/.test(utterance) ? "네, 상담해 드려요 🙂" : undefined));
  // "가죽이 벗겨져서 하얗게 보여요"처럼 지금 품목 이름이 든 증상 말에는 카드만 다시 띄우지 않고 받았다고 함
  if (found && !newService && !repeatWithWorry && !place && !unavailable && !alsoItems.length && text.length > 8) return say("말씀하신 내용도 함께 볼게요.");
  if ((consumed && !(repeatWithWorry && !place && !unavailable)) || alsoItems.length) return say();

  if (greetings.has(text) || !text) return {};
  if (/^(?:잠깐|잠시|잠깐만|잠시만)(?:요|만요|기다려주세요|만기다려주세요)?$/.test(text)) return { lead: "네, 천천히 하세요 🙂", quiet: true };
  // "잠깐 애기 좀 보고 올게요", "밥 먹고 올게요"
  if (!/[?？]/.test(utterance) && /(?:보고|하고|먹고|갔다|다녀|씻고|챙기고)(?:좀)?(?:올게요|올께요|올게|오겠습니다|올게용)$/.test(text)) return { lead: "네, 천천히 다녀오세요 🙂", quiet: true };
  // "음.. 알겠어요", "아 네"처럼 앞에 붙은 감탄사와 점은 떼고 봄
  const bare = text.replace(/[.,~…·]+/g, "").replace(/^(?:(?:아하|아항|오호|[ㅋㅎ]+|음+|아+|어+|오+|그럼|네|넹|넵|예)(?=.))+/, "");
  // "친절하시네요 ㅎㅎ" — 칭찬에는 고맙다고만
  if (/^(?:와|우와|오)?(?:친절하(?:시네요|세요|십니다|시다|네요)|설명(?:을)?잘해주시네요|답(?:변)?(?:이)?빠르(?:네요|시네요)|빠르시네요|최고(?:예요|에요|네요|입니다))$/.test(bare.replace(/[ㅋㅎ~!.^]+$/, ""))) return { lead: "좋게 말씀해 주셔서 감사해요 🙂" };
  if ([bare, text.replace(/[.,~…·!]+/g, "")].some(word => /^(?:감사(?:합니다|해요)?|고마워요|고맙습니다|네|넵|알겠습니다|알겠어요|알았어요|알겠슴다|알겠심다|알겠음|알겠슴니다|알겠당|넹|넵넵|네네|ㅇㅇ|응|웅|그렇군요|그렇구나|그렇구나요|그렇네요|그러시군요|그렇겠네요|그렇겠군요|아하|좋아요|좋네요|좋습니다|ㅇㅋ|오케이|ok|okay|오키|오키요|오키도키|옙|옙옙|넹넹|네넹|알겠어용|좋아용|굿|ㅋ+|ㅎ+)$/.test(word))) {
    return { lead: "언제든 편하게 물어보세요 🙂" };
  }
  // 자모·영문만 친 말(예: ㅁㄴㅇㄹ, asdf)에는 아는 척 답하지 않음 — 아래에 지금 할 일을 한 줄로 다시 알려 줌
  if (!/[가-힣0-9]/.test(text) && /[ㄱ-ㅎㅏ-ㅣa-z]/.test(text) && text.length <= 20) return { lead: "제가 잘 알아듣지 못했어요." };
  return null;
}

/**
 * AI 답을 카드와 맞춤 — 아래 카드가 다음 할 일을 안내하므로 "사진 보내 주세요" 같은 요청 문장은 빼고,
 * 사진이 없다고 한 고객에게는 사진 이야기를 빼고, 딱딱한 "-니다"는 해요체로 바꿈.
 */
export function politeAnswer(text: string, c: Conversation) {
  const soft = text
    .replace(/가능합니다/g, "가능해요").replace(/드립니다/g, "드려요").replace(/됩니다/g, "돼요")
    .replace(/합니다/g, "해요").replace(/있습니다/g, "있어요").replace(/없습니다/g, "없어요").replace(/다릅니다/g, "달라요");
  const sentences = soft.split(/(?<=[.!?요])\s+/).map(line => line.trim()).filter(Boolean);
  const asks = /(?:보내|올려|첨부해|골라|선택해|알려)\s?(?:주세요|주시면|주실)|준비되(?:시면|면)/;
  const kept = sentences.filter((line, i) => {
    if (c.noPhoto && /사진/.test(line)) return false;
    return i === 0 || !asks.test(line);
  });
  const answer = kept.join(" ");
  // 바꾸지 못한 딱딱한 말투가 남으면 정해진 답으로
  return /(?:습|ㅂ)니다|니다[.!]?(?:\s|$)/.test(answer) ? "" : answer;
}

/** 사진 판독 결과를 고객에게 보여줄 한두 줄로 — 품목을 몰랐으면 채우고, 고객이 고른 품목은 바꾸지 않음 */
export function photoReadLead(read: { item: Item | null; observation: string } | null, c: Conversation, received: string) {
  const knewItem = Boolean(c.service);
  if (!c.service && read?.item) c.service = read.item;
  const lines = [received];
  // 고객이 고른 품목과 사진 판독이 다르면 판독 문장은 빼고 고객 선택을 따름
  if (read?.observation && read.item === c.service) lines.push(read.observation);
  // 사진을 보고 품목을 정했으면 무엇으로 적었는지 알려 줌 — 다르면 요약 카드에서 바꿀 수 있음
  if (!knewItem && c.service) lines.push(`품목은 ‘${itemName(c)}’${ro(itemName(c))} 적어 둘게요.`);
  if (c.service === "upper") lines.push("처진 장은 사용을 멈추고 아래에서 떨어져 주세요.");
  // 품목을 모르면 아래 "어떤 가구를 고칠까요?" 카드가 물음
  if (c.service) lines.push("정확한 상태와 비용은 담당자가 직접 보고 알려드릴게요.");
  return lines.join("\n");
}
