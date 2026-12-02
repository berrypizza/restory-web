import { findService, services } from "@/lib/consultation-services";
import { findArea, isItem, newConversation, type Conversation, type Item, type SkillRequest, type Step } from "./conversation";

/*
 * 카카오톡 상담 흐름 — 한 번에 하나만 묻고, 모든 답은 버튼으로 고를 수 있게.
 *   ① 품목 → ② 사진 → ③ 지역 → 요약 확인 → 담당자 연결
 * 고객이 어떤 순서로 말해도(사진 먼저, 지역 먼저) 받은 것은 채우고 빈 칸만 이어서 물어요.
 * 중간 질문(비용·일정 등)에는 한두 줄로 답하고 같은 단계 버튼을 다시 띄워요.
 */

export type Choice = { label: string; message: string; pick: string };
export type Reply = { lead?: string; handoff?: boolean; hidePick?: string };
export type StepView = { title: string; text: string; choices: Choice[]; button: string };

export const COUNSELOR_LABEL = "리스토리 AI 상담사 리사";
export const COUNSELOR_GREETING = `안녕하세요, ${COUNSELOR_LABEL}예요`;

const ITEMS: readonly [Item, string][] = [
  ["doors", "싱크대 문짝"], ["upper", "상부장 처짐"], ["lower", "하부장 밑판"], ["counter", "상판 크랙"],
  ["sofa", "소파 꺼짐"], ["chairs", "의자 천갈이"], ["leather", "가죽 수선"], ["other", "기타 가구"],
];
const AREAS = ["서울", "인천", "경기", "그 외 지역"] as const;

const OTHER_GUIDE = {
  overview: "어떤 가구든 사진으로 먼저 살펴볼게요.",
  photos: "가구 전체 한 장, 불편한 부분 가까이 한 장이면 충분해요.",
};
const HOW_TO_SEND = "입력창 옆 + 버튼 → 앨범에서 골라 보내면 돼요.";

export const itemLabel = (item: Item) => (item === "other" ? "기타 가구" : services[item].label);

export function nextStep(c: Conversation): Step {
  if (!c.service) return "item";
  if (!c.photos && !c.noPhoto) return "photo";
  if (!c.area) return "area";
  return "confirm";
}

export function stepView(step: Step, c: Conversation, greeting: boolean): StepView {
  const help = "상담원과 바로 대화";
  if (step === "item") return {
    title: greeting ? COUNSELOR_GREETING : "어떤 가구를 고칠까요?",
    text: greeting
      ? "사진 한 장이면 수리 방법과 예상 비용을 알려드려요.\n어떤 가구를 고칠까요?"
      : "고를 게 없으면 ‘기타 가구’를 눌러 주세요.",
    choices: [
      ...(c.photos ? [] : [{ label: "📷 사진부터 보낼게요", message: "사진부터 보낼게요", pick: "photo:first" }]),
      ...ITEMS.map(([key, label]) => ({ label, message: label, pick: `item:${key}` })),
    ],
    button: help,
  };
  if (step === "photo") {
    const item = c.service ?? "other";
    const guide = item === "other" ? OTHER_GUIDE : services[item];
    const paragraphs = [guide.overview, `📷 ${guide.photos}\n${HOW_TO_SEND}`];
    if (item !== "other") paragraphs.push(`💰 ${services[item].cost}`);
    return {
      title: `${itemLabel(item)} · 사진을 보내 주세요`,
      text: fit(paragraphs),
      choices: [
        { label: "사진 없이 할게요", message: "사진 없이 할게요", pick: "photo:skip" },
        { label: "다른 품목이에요", message: "다른 품목이에요", pick: "edit:item" },
      ],
      button: help,
    };
  }
  if (step === "area") return {
    title: "어느 지역인가요?",
    text: "구·동까지 적어 주시면 방문 일정 안내가 더 빨라요.\n예) 인천 서구, 수원 영통",
    choices: AREAS.map(label => ({ label, message: label, pick: `area:${label}` })),
    button: help,
  };
  return {
    title: "이 내용으로 담당자에게 연결할게요",
    text: [
      `품목 · ${itemLabel(c.service ?? "other")}`,
      `지역 · ${c.areaLabel ?? "확인 필요"}`,
      `사진 · ${c.photos ? `${c.photos}장` : "없음 (말로 설명)"}`,
      "",
      "아래 ‘담당자 연결하기’를 누르면 담당자가 이어서 수리 방법과 예상 비용을 알려드려요.",
    ].join("\n"),
    choices: [
      { label: "품목 바꾸기", message: "품목 바꿀게요", pick: "edit:item" },
      { label: "지역 바꾸기", message: "지역 바꿀게요", pick: "edit:area" },
      { label: "사진 추가할게요", message: "사진 추가할게요", pick: "photo:more" },
    ],
    button: "담당자 연결하기",
  };
}

/** 카톡 카드 설명 400자 제한 — 넘치면 뒤 문단부터 뺌 (문장 중간에서 자르지 않음) */
function fit(paragraphs: string[], limit = 380) {
  const kept = [...paragraphs];
  while (kept.length > 1 && kept.join("\n\n").length > limit) kept.pop();
  return kept.join("\n\n");
}

/** 사진을 먼저 받아 사진 안내 카드를 건너뛸 때 — 품목 설명(상부장은 안전 안내 포함)과 비용을 한 번은 보여줌 */
function skippedGuide(c: Conversation) {
  if (!c.service || c.service === "other" || (!c.photos && !c.noPhoto)) return undefined;
  const guide = services[c.service];
  return `${guide.overview}\n💰 ${guide.cost}`;
}

export function fallback(): Reply {
  return { lead: "좋은 질문이에요. 그 부분은 담당자가 사진을 보고 정확히 알려드릴게요." };
}

const restartCommands = new Set(["처음으로", "처음부터", "시작", "시작하기", "홈", "새상담", "다른품목상담"]);
const greetings = new Set(["안내", "사용안내", "help", "안녕", "안녕하세요", "하이", "문의", "문의가능", "상담", "상담가능",
  "상담접수", "상담신청", "접수", "접수하기", "견적문의", "견적요청", "사진상담"]);

function applyPick(pick: string, c: Conversation): Reply | null {
  const [kind, value = ""] = pick.split(":");
  if (kind === "item" && isItem(value)) {
    c.service = value;
    return { lead: skippedGuide(c) };
  }
  if (kind === "area" && (AREAS as readonly string[]).includes(value)) {
    c.area = value === "그 외 지역" ? "other" : "metro";
    c.areaLabel = value;
    return c.area === "other" ? { lead: "그 외 지역도 거리와 작업 내용을 보고 가능하면 찾아가요." } : {};
  }
  if (pick === "photo:skip") {
    c.noPhoto = true;
    return { lead: "괜찮아요. 사진 없이도 상담할 수 있어요." };
  }
  if (pick === "photo:first") return { lead: `좋아요. ${HOW_TO_SEND}\n여러 장을 한 번에 골라도 돼요.`, hidePick: "photo:first" };
  if (pick === "photo:more") return { lead: `${HOW_TO_SEND}\n받는 대로 바로 확인할게요.` };
  if (pick === "edit:item") {
    c.service = null;
    return {};
  }
  if (pick === "edit:area") {
    c.area = null;
    c.areaLabel = null;
    return {};
  }
  return null;
}

export function answerTurn(body: SkillRequest, utterance: string, attachedCount: number, c: Conversation): Reply | null {
  const attached = attachedCount > 0;
  const text = utterance.replace(/\s+/g, "").replace(/[.!?~。！？]+$/, "").toLowerCase();
  const blocks = [body.intent?.name, body.userRequest?.block?.name];

  if (restartCommands.has(text) || blocks.includes("웰컴 블록")) {
    Object.assign(c, newConversation());
    return {};
  }

  const pick = body.action?.clientExtra?.pick;
  if (typeof pick === "string") {
    const picked = applyPick(pick, c);
    if (picked) return picked;
  }

  // 사람을 찾거나 같은 질문 반복에 지쳤으면 바로 넘김
  if (/같은말|같은답|자꾸.*(?:물어|물으|반복)|말이자꾸|다시묻|답변.*반복|반복.*(?:답변|질문)/.test(text)) {
    return { lead: "번거롭게 해서 죄송해요.", handoff: true };
  }
  if (/^(?:상담직원|상담원|상담사|담당자|직원|사람)$|(?:상담직원|상담원|상담사|담당자|사람|직원)(?:에게|한테|이랑|과|와)?(?:직접)?(?:문의|연결|상담|채팅|통화|얘기|대화|바꿔)/.test(text)) {
    return { handoff: true };
  }

  if (/다른품목|품목(?:을)?바꿀|품목변경|잘못골랐/.test(text)) return applyPick("edit:item", c);
  if (/지역(?:을)?바꿀|지역변경|지역잘못/.test(text)) return applyPick("edit:area", c);
  if (/사진(?:을)?(?:더|추가)/.test(text) && !attached) return applyPick("photo:more", c);
  if (/^사진(?:부터|먼저)(?:보낼게요|보낼께요|보낼게|보내도되나요)?$/.test(text)) return applyPick("photo:first", c);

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
  const unavailable = !attached && /사진.{0,8}(?:없|못|어려|나중|힘들)/.test(text);
  if (unavailable) {
    c.noPhoto = true;
    consumed = true;
  }

  const service = /^기타(?:가구|문의)?$/.test(text) ? "other" : findService(text);
  const newService = Boolean(service && service !== c.service);
  if (service) {
    c.service = service;
    consumed = true;
  }

  const area = findArea(utterance);
  if (area) {
    c.area = area.kind;
    c.areaLabel = area.label;
    consumed = true;
  } else if (before === "area" && !attached && !service) {
    // 목록에 없는 동네 이름(예: 가정동이요)도 받아 둠 — 숫자가 섞인 상세 주소는 저장하지 않음
    const place = /^([가-힣]{1,8}(?:\s[가-힣]{1,8})?(?:동|구|시|군|읍|면|리))(?:이요|요|이에요|예요|입니다)?$/.exec(utterance.trim());
    if (place) {
      c.area = "unknown";
      c.areaLabel = place[1];
      consumed = true;
    }
  }

  // ── 중간 질문에는 한두 줄로 답하고 흐름은 그대로 ──
  const guide = c.service && c.service !== "other" ? services[c.service] : null;
  if (/출장비|방문비/.test(text)) return { lead: "출장비는 지역과 작업 내용을 보고 견적에 함께 안내해 드려요." };
  if (/가격|비용|견적|얼마|금액|단가/.test(text)) {
    if (guide) return { lead: `💰 ${guide.cost}` };
    if (c.service === "other") return { lead: "기타 가구는 사진을 보고 담당자가 예상 비용을 알려드려요." };
    return { lead: "품목마다 달라요. 어떤 가구인지 고르시면 바로 알려드릴게요." };
  }
  if (/소요시간|얼마나걸|몇시간|시간이얼마|작업시간|시공시간/.test(text)) {
    return { lead: "작업 시간은 수리 범위에 따라 달라요. 담당자가 사진을 보고 방문 전에 알려드려요." };
  }
  if (/언제|일정|예약|가능한날|방문시간|빨리|급해|(?:오늘|내일|주말|평일).*(?:방문|가능|와)/.test(text)) {
    return { lead: "사진을 보고 담당자가 가장 빠른 방문 날짜를 알려드려요. 원하는 날이 있으면 편하게 적어 주세요." };
  }
  if (/지역|출장|어디까지|와주|오시나|오나요|가능한가요/.test(text) && (area || /지역|출장|어디까지/.test(text))) {
    if (area?.kind === "metro") return { lead: `네, ${area.label}도 찾아가요.` };
    if (area?.kind === "other") return { lead: `${area.label}은 거리와 작업 내용을 보고 방문 가능 여부를 안내해 드려요.` };
    return { lead: "서울·인천·경기는 어디든 찾아가요. 그 외 지역도 거리와 작업 내용을 보고 안내해요." };
  }
  if (!unavailable && /사진|이미지/.test(text) && /어떤|어떻게|무슨|찍|몇장|보내는법|보내면|보내야/.test(text)) {
    return { lead: `📷 ${(guide ?? OTHER_GUIDE).photos}\n${HOW_TO_SEND}` };
  }
  if (/색상|색감|색차이|색깔|무슨색|색(?:을|은)?고[르를]|컬러|원목느낌|무늬/.test(text)) {
    if (c.service === "doors") return { lead: "여러 색상과 무늬 샘플 중에서 고를 수 있어요. 담당자가 상담할 때 샘플을 함께 안내해 드려요." };
    return { lead: "부분 교체는 색 차이가 날 수 있어요. 기존 색과 광택에 가장 가까운 자재를 찾아 비교해 드려요." };
  }
  if (/주소|전화번호|연락처/.test(text)) {
    return { lead: "주소와 연락처는 담당자와 방문 일정을 정할 때만 여쭤봐요. 지금은 지역만 알려 주시면 돼요." };
  }

  // ── 정보를 받았으면 확인 한 줄 + 다음 단계 ──
  if (attached || (reportedPhoto && consumed)) {
    if (!c.service) return { lead: "사진 받았어요 👍" };
    if (before === "photo") return { lead: `사진 ${c.photos}장 받았어요. 더 있으면 이어서 보내 주세요.` };
    return { lead: `추가 사진도 받았어요 (모두 ${c.photos}장).` };
  }
  if (unavailable) return { lead: "괜찮아요. 사진 없이도 상담할 수 있어요." };
  if (area?.kind === "other") return { lead: `${area.label}도 거리와 작업 내용을 보고 가능하면 찾아가요.` };
  if (newService) return { lead: skippedGuide(c) };
  if (consumed) return {};

  if (greetings.has(text) || !text) return {};
  if (/^(?:감사(?:합니다|해요)?|고마워요|고맙습니다|네|넵|알겠습니다|알겠어요|ㅇㅋ|오케이)$/.test(text)) {
    return { lead: "언제든 편하게 물어보세요 🙂" };
  }
  return null;
}

/** 사진 판독 결과를 고객에게 보여줄 한두 줄로 — 품목을 몰랐으면 채우고, 고객이 고른 품목은 바꾸지 않음 */
export function photoReadLead(read: { item: Item | null; observation: string } | null, c: Conversation, received: string) {
  const knewItem = Boolean(c.service);
  if (!c.service && read?.item) c.service = read.item;
  const lines = [received];
  // 고객이 고른 품목과 사진 판독이 다르면 판독 문장은 빼고 고객 선택을 따름
  if (read?.observation && read.item === c.service) lines.push(read.observation);
  if (c.service === "upper") lines.push("처진 장은 사용을 멈추고 아래에서 떨어져 주세요.");
  if (c.service) lines.push("정확한 상태와 비용은 담당자가 직접 보고 알려드릴게요.");
  else if (!knewItem) lines.push("어떤 가구인지 아래에서 골라 주세요.");
  return lines.join("\n");
}
