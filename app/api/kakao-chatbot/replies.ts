import { findService, services } from "@/lib/consultation-services";
import { randomUUID } from "node:crypto";
import { findArea, isItem, newConversation, type Conversation, type Item, type SkillRequest, type Step } from "./conversation";
import { looksLikePhoneAttempt, readPhoneNumber } from "./intake";

/*
 * 카카오톡 상담 흐름 — 한 번에 하나만 묻고, 모든 답은 버튼으로 고를 수 있게.
 *   ① 품목 → ② 사진(보안 사진 보내기 버튼) → ③ 지역 → 요약 확인 → ④ 휴대폰 번호 → 접수 완료
 * 번호를 남기지 않으려는 고객은 언제든 담당자 채팅으로 바로 이어짐.
 * 고객이 어떤 순서로 말해도(사진 먼저, 지역 먼저) 받은 것은 채우고 빈 칸만 이어서 물어요.
 * 중간 질문(비용·일정 등)에는 한두 줄로 답하고 같은 단계 버튼을 다시 띄워요.
 */

/** block이 있으면 그 블록(사진 보내기 플러그인)을 바로 엶 */
export type Choice = { label: string; message: string; pick: string; block?: string };
export type Reply = { lead?: string; handoff?: boolean; hidePick?: string; submitPhone?: string };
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
const sendPhoto = (label = "📷 사진 보내기"): Choice => ({ label, message: "사진 보내기", pick: "photo:plugin", block: PHOTO_BLOCK_ID });
const leavePhone: Choice = { label: "📞 번호 남기기", message: "번호 남길게요", pick: "phone:start" };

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
const HOW_TO_SEND = "아래 ‘📷 사진 보내기’를 누르면 앨범에서 바로 골라 보낼 수 있어요.";
// 사진 보내기 버튼(보안 이미지)은 휴대폰에서만 열림 — 말풍선 안내에는 PC 방법도 덧붙임
const HOW_TO_SEND_ANY = `${HOW_TO_SEND}\nPC에서는 입력창 아래 파일 버튼으로 보내 주세요.`;

export const itemLabel = (item: Item) => (item === "other" ? "기타 가구" : services[item].label);

export function nextStep(c: Conversation): Step {
  if (c.submitted) return "done";
  if (!c.service) return "item";
  if (!c.photos && !c.noPhoto) return "photo";
  if (!c.area) return "area";
  return c.phoneAsked ? "phone" : "confirm";
}

const readyToSubmit = (c: Conversation) => !c.submitted && Boolean(c.service && (c.photos || c.noPhoto) && c.area);

function summary(c: Conversation) {
  return [
    `품목 · ${itemLabel(c.service ?? "other")}`,
    `지역 · ${c.areaLabel ?? "확인 필요"}`,
    `사진 · ${c.photos ? `${c.photos}장` : "없음 (말로 설명)"}`,
  ].join("\n");
}

export function stepView(step: Step, c: Conversation, greeting: boolean): StepView {
  const help = "상담원과 바로 대화";
  if (step === "item") return {
    title: greeting ? COUNSELOR_GREETING : "어떤 가구를 고칠까요?",
    text: greeting
      ? "사진 한 장이면 수리 방법과 예상 비용을 알려드려요.\n어떤 가구를 고칠까요?"
      : "고를 게 없으면 ‘기타 가구’를 눌러 주세요.",
    choices: [
      ...(c.photos ? [] : [sendPhoto("📷 사진부터 보낼게요")]),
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
      primary: sendPhoto(),
      choices: [
        sendPhoto(),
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
  if (step === "phone") return {
    title: "연락받으실 번호를 알려 주세요 📱",
    text: [
      "채팅창에 번호만 적어 보내 주세요.\n예) 010-1234-5678",
      "번호는 품목·지역·사진과 함께 상담 연락과 방문 일정 안내에만 써요. 번호를 보내시면 이에 동의하신 걸로 할게요.",
    ].join("\n\n"),
    choices: [
      { label: "카톡으로만 상담할게요", message: "카톡으로만 상담할게요", pick: "phone:skip" },
      { label: "품목 바꾸기", message: "품목 바꿀게요", pick: "edit:item" },
    ],
    button: "카톡으로 상담",
  };
  if (step === "done") return {
    title: "접수됐어요 ✅",
    text: `${summary(c)}\n\n담당자가 ${c.photos ? "사진을 보고 " : "내용을 확인하고 "}남겨 주신 번호로 연락드릴게요.\n급하시면 ${PHONE_NUMBER}로 전화 주세요.`,
    choices: [{ label: "처음으로", message: "처음으로", pick: "restart" }],
    button: "카톡으로 상담",
    call: true,
  };
  return {
    title: "이 내용으로 접수할게요",
    text: `${summary(c)}\n\n📞 번호를 남겨 주시면 담당자가 ${c.photos ? "사진을 보고 " : ""}수리 방법과 예상 비용을 연락드려요. 카톡으로 바로 이야기하셔도 돼요.`,
    primary: leavePhone,
    choices: [
      leavePhone,
      { label: "품목 바꾸기", message: "품목 바꿀게요", pick: "edit:item" },
      { label: "지역 바꾸기", message: "지역 바꿀게요", pick: "edit:area" },
      sendPhoto("📷 사진 추가"),
    ],
    button: "카톡으로 상담",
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
  if (pick === "photo:first") return { lead: `좋아요. ${HOW_TO_SEND_ANY}\n여러 장을 한 번에 골라도 돼요.`, hidePick: "photo:first" };
  if (pick === "phone:start" && readyToSubmit(c)) {
    c.phoneAsked = true;
    c.intakeId ??= randomUUID();
    return {};
  }
  if (pick === "phone:skip") {
    c.phoneAsked = false;
    return { lead: "좋아요. 담당자가 카톡으로 이어서 안내해 드릴게요.", handoff: true };
  }
  if (pick === "photo:more") {
    c.phoneAsked = false;
    return { lead: `${HOW_TO_SEND_ANY}\n받는 대로 바로 확인할게요.` };
  }
  // 내용을 고치면 요약 카드부터 다시 보여줌
  if (pick === "edit:item") {
    c.service = null;
    c.phoneAsked = false;
    return {};
  }
  if (pick === "edit:area") {
    c.area = null;
    c.areaLabel = null;
    c.phoneAsked = false;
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

  // ── 번호를 보내면 접수 (번호는 상담 상태에 담지 않고 바로 접수로 넘김) ──
  const phone = attached ? null : readPhoneNumber(utterance);
  if (phone) {
    if (readyToSubmit(c)) {
      c.phoneAsked = true;
      c.intakeId ??= randomUUID();
      return { submitPhone: phone };
    }
    if (c.submitted) return { lead: `번호를 바꾸시려면 담당자에게 알려 주세요. 급하시면 ${PHONE_NUMBER}로 전화 주세요.` };
    return { lead: "번호는 마지막에 받을게요. 먼저 아래 내용부터 알려 주세요." };
  }
  if (nextStep(c) === "phone" && !attached && looksLikePhoneAttempt(utterance)) {
    return { lead: "번호를 다시 확인해 주세요. 예) 010-1234-5678" };
  }

  if (/다른품목|품목(?:을)?바꿀|품목변경|잘못골랐/.test(text)) return applyPick("edit:item", c);
  if (/지역(?:을)?바꿀|지역변경|지역잘못/.test(text)) return applyPick("edit:area", c);
  if (/사진(?:을)?(?:더|추가)/.test(text) && !attached) return applyPick("photo:more", c);
  if (/^사진(?:부터|먼저)(?:보낼게요|보낼께요|보낼게|보내도되나요)?$/.test(text)) return applyPick("photo:first", c);
  if (/^(?:번호|전화번호|연락처)(?:남길게요|남길께요|남기기|남길게|드릴게요)$/.test(text)) return applyPick("phone:start", c) ?? {};
  if (/^(?:카톡|카카오톡)으로만?(?:상담|할게요|상담할게요)/.test(text)) return applyPick("phone:skip", c);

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
    // "인천 서구"처럼 짧게 지역만 적었으면 구·동까지 남김 (숫자가 섞인 상세 주소는 남기지 않음)
    const spoken = utterance.trim().replace(/\s+/g, " ").replace(/(?:이요|이에요|예요|입니다|요)$/, "");
    c.areaLabel = spoken.length <= 20 && /^[가-힣]{2,8}(?: [가-힣]{1,8}){1,2}$/.test(spoken) && spoken.includes(area.label) ? spoken : area.label;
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
    return { lead: `📷 ${(guide ?? OTHER_GUIDE).photos}\n${HOW_TO_SEND_ANY}` };
  }
  if (/색상|색감|색차이|색깔|무슨색|색(?:을|은)?고[르를]|컬러|원목느낌|무늬/.test(text)) {
    if (c.service === "doors") return { lead: "여러 색상과 무늬 샘플 중에서 고를 수 있어요. 담당자가 상담할 때 샘플을 함께 안내해 드려요." };
    return { lead: "부분 교체는 색 차이가 날 수 있어요. 기존 색과 광택에 가장 가까운 자재를 찾아 비교해 드려요." };
  }
  if (/주소|전화번호|연락처/.test(text)) {
    return { lead: "상세 주소는 담당자가 방문 일정을 정할 때 여쭤봐요. 연락처는 마지막에 ‘번호 남기기’로 받아요." };
  }

  // ── 정보를 받았으면 확인 한 줄 + 다음 단계 ──
  if (attached || (reportedPhoto && consumed)) {
    if (c.submitted) return { lead: "사진 받았어요. 접수 뒤에 보내신 사진은 담당자와 채팅할 때 함께 보내 주시면 바로 볼 수 있어요." };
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
