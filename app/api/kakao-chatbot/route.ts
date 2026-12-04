import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { SITE_URL } from "@/lib/landing-seo";
import { services } from "@/lib/consultation-services";
import { countAttachedPhotos, extractPhotoUrls, kakaoCallbackUrl, newConversation, persistConversation, readConversation, rememberPhotos, rememberQuestion, saveConversation, type Conversation, type SkillRequest, type Step } from "./conversation";
import { canFileIntake, readCustomerName, readPhoneNumber, saveIntake } from "./intake";
import { answerTurn, CHAT_BLOCK_ID, COUNSELOR_GREETING, COUNSELOR_LABEL, fallback, isQuestion, itemName, namesPickedItem, nextStep, politeAnswer, PHONE_NUMBER, photoReadLead, replyByKind, stepView, type Choice, type Reply } from "./replies";
import { onlyDefers, staysOnTopic } from "./screen";
import { readPhotos } from "./vision";

export const runtime = "nodejs";
// 카카오에는 5초 안에 답함. 사진 판독은 응답 뒤 콜백으로 이어서 보내므로 함수 시간은 넉넉히 둠
export const maxDuration = 30;
const PHOTO_WAIT_TEXT = "확인하고 있어요 😊 잠시만 기다려 주세요.";
const INTAKE_WAIT_TEXT = "접수하고 있어요 😊 잠시만 기다려 주세요.";
const INTAKE_FAILED_TEXT = "접수 중 문제가 생겼어요. 카톡으로 바로 이어서 상담해 드릴게요.";

// 카카오는 5초 안에 답이 없으면 실패로 봄 — AI 답변은 3초까지만 기다리고 정해진 답으로 넘어감
// 함수가 서울로 옮겨 상태를 불러오는 시간이 0.1~0.3초로 줄어 AI에 조금 더 줌 — 3.5초에서는 새로 뜬 서버의 시작 시간(약 0.7초)까지 더해 4.6초가 나와 카카오 5초에 너무 가까웠음 → 3.2초
const AI_RESPONSE_TIMEOUT_MS = 3200;
/** 요청을 받은 뒤 답을 보낼 때까지 쓸 수 있는 시간 (카카오 제한 5초에서 오가는 시간을 뺌) */
const REPLY_BUDGET_MS = 4300;
/** 답하기 전에 상태 저장을 기다리는 최대 시간 */
const SAVE_WAIT_MS = 1200;
// 인사 카드 사진은 2:1 배너 — 1:1 사진이면 카카오가 버튼을 가로 2개(각 8자)로 줄여 "📷 사진부터…"처럼 잘림
const COUNSELOR_PHOTO = {
  imageUrl: new URL("/images/ritori-counselor-wide.jpg", SITE_URL).href,
  altText: COUNSELOR_LABEL,
  fixedRatio: false,
};
const SYSTEM_PROMPT = `너는 ${COUNSELOR_LABEL}다. 카카오톡에서 가구 수리·리폼 상담을 맡는다.
고객이 물어본 것에만 쉬운 한국어 해요체로 답한다. 모든 문장은 '요'로 끝내고 '-습니다/-ㅂ니다'는 쓰지 않는다. 한두 문장, 120자 이내로 쓴다.
다음 단계 안내는 답변 아래 카드가 따로 하므로, 답변에는 질문에 대한 답만 쓴다. 사진을 보내 달라, 품목·지역을 골라 달라, 준비되면 알려 달라처럼 고객에게 할 일을 시키지 않고, 메뉴나 버튼 이름을 나열하지 않는다.
웹사이트 양식이나 다른 곳으로 안내하지 않는다. 이 채팅에서 사진을 받고 담당자가 이어서 답한다.
검토 전에는 수리 가능 여부, 원인, 색상 일치, 금액, 방문 일정을 확정하지 않는다. 모르는 작업이나 정책은 담당자가 확인한다고 짧게 말한다.
예) 고객: 식탁 다리가 흔들리는데 고쳐주시나요? → 식탁 다리 흔들림도 상담해 드려요. 고칠 수 있는지는 사진을 보고 담당자가 알려드릴게요.
사진을 직접 살펴봤다거나 접수·예약·연결을 마쳤다고 말하지 않는다. 상세 주소나 연락처를 묻지 않는다.
전화 상담도 한다: 고객이 이 채팅에 번호를 남기면 담당자가 전화하고, 급하면 대표번호 1688-2957로 바로 걸 수 있다. "전화 상담은 어렵다"고 말하지 않는다. 번호를 남기면 담당자가 24시간 안에 연락한다.
알고 있는 사실은 이것뿐이다: 상호는 리스토리 스튜디오, 사무실은 인천 서구, 서울·인천·경기 고객 댁으로 찾아가서 고친다, 안내 금액은 부가세 별도다.
리스토리가 하는 일: 싱크대 문짝 교체, 상부장 처짐 수리, 하부장 밑판 교체, 상판 크랙 보수, 냉장고장 리폼, 소파 꺼짐 수리, 의자 천갈이, 가죽 수선, 그 밖의 가구 수리·리폼 상담. 이 목록에 없는 일은 한다/안 한다를 말하지 않는다.
고객이 묻지 않고 증상이나 사정만 말하면 원인·해결 방법을 말하지 말고 '곰팡이 냄새도 함께 볼게요.'나 '손잡이 이야기도 담당자에게 전해 둘게요.'처럼 그 내용을 짚어 한 문장으로 받는다.
답이 위 사실이나 아래 '현재 상담 정보'에서 바로 나오지 않으면, 무엇을 물었는지만 짚어 '○○는 담당자가 확인해서 알려드릴게요'처럼 한 문장으로 쓴다. 짐작, 일반 상식, "보통 ~해요", "~중에서 고를 수 있어요", "~하지 않아요"처럼 정해지지 않은 조건을 지어낸 답은 쓰지 않는다.
이 밖의 사실(매장 방문, 주차, 결제 수단, 계약금, 할인, 작업 중 먼지·냄새·소음, 폐기물 처리, 작업 시간, 반려동물 등)은 지어내지 말고 담당자가 알려준다고만 한다. 질문 뜻이 분명하지 않으면 짐작해서 답하지 않는다.
상부장이 떨어질 위험이 있으면 사용을 멈추고 장 아래를 피하도록 안내한다. 인사, 맺음말, 마크다운, 대괄호, 버튼 이름은 쓰지 않는다.`;

type Output = Record<string, unknown>;
/** 접수함에 올린 내용이 바뀌었는지 보는 값 */
const draftKey = (c: Conversation) => JSON.stringify([c.service, c.otherLabel, c.areaLabel, c.photos, c.noPhoto, c.note, c.questions]);

/**
 * 답하기 전에 상태 저장을 잠깐 기다림 — 고객의 다음 말이 다른 서버로 가도 이어지게 (카카오 5초 안에서만).
 * started를 넘기지 않으면 기다리지 않음 (이미 오래 걸린 접수 저장 뒤 등)
 */
async function respond(reply: Reply, c: Conversation, userId: string | null, firstTurn: boolean, started?: number) {
  const saving: Promise<void>[] = [];
  const payload = skillResponse(reply, c, firstTurn, () => { saving.push(store(userId, c)); });
  const wait = started === undefined ? 0 : Math.min(SAVE_WAIT_MS, REPLY_BUDGET_MS - (Date.now() - started));
  if (saving.length && wait > 0) await Promise.race([Promise.all(saving), new Promise(resolve => setTimeout(resolve, wait))]);
  return NextResponse.json(payload);
}

/** 단계별 한 줄 안내 — 품목·사진·지역·번호 단계에서 다른 질문에 답한 뒤 붙임 */
const STEP_NUDGE: Partial<Record<Step, { skip: RegExp; text: string }>> = {
  item: { skip: /가구|품목|골라/, text: "고칠 가구를 아래에서 골라 주세요 🙂" },
  photo: { skip: /사진|📷/, text: "사진을 보내 주시면 바로 이어서 볼게요 🙂" },
  area: { skip: /지역|동네|어디/, text: "지역만 알려 주시면 바로 이어서 안내할게요 🙂" },
  confirm: { skip: /번호|사진|📷/, text: "번호만 보내 주시면 바로 접수돼요 🙂" },
  phone: { skip: /번호|사진|📷/, text: "번호만 보내 주시면 바로 접수돼요 🙂" },
};

function skillResponse(reply: Reply, c: Conversation, firstTurn: boolean, save: () => void) {
  const outputs: Output[] = [];
  const operator = (label: string) => ({ label, action: "operator" });

  if (reply.handoff) {
    if (reply.lead) outputs.push({ simpleText: { text: reply.lead } });
    outputs.push({ textCard: {
      title: "담당자와 바로 이야기할 수 있어요",
      description: "아래 버튼을 누르면 담당자와 1:1 채팅으로 이어져요.",
      buttons: [operator("상담원 연결")],
    } });
    save();
    return body(outputs, [], "담당자와 바로 이야기할 수 있어요");
  }

  const step = nextStep(c);
  // 같은 단계에서 질문만 오갔다면 카드는 다시 띄우지 않음 — 바로 위에 같은 카드가 있음
  // (요약 카드는 사진·지역 등 내용이 바뀌었으면 새 요약으로, 품목 카드는 사진만 먼저 받았으면 질문을 다시 띄움)
  const repeatStep = Boolean(reply.quiet) || (c.lastStep === step && Boolean(reply.lead) && !((step === "confirm" || step === "item") && reply.refresh));
  const greetOnCard = firstTurn && step === "item" && !reply.lead;
  const view = stepView(step, c, greetOnCard);
  c.lastStep = step;
  save();
  // 버튼에 지금 상태를 실어 보냄 — 다음 요청이 다른 서버로 가도 흐름이 이어짐
  const snapshot = { ...c };
  const extra = (choice: Choice) => ({ consultation: snapshot, pick: choice.pick });
  // 버튼은 발화 매칭을 거치지 않고 블록으로 바로 감 — 사진 보내기는 보안 이미지 블록, 나머지는 리사 상담 버튼 블록
  const choiceAction = (choice: Choice) => ({
    label: choice.label, action: "block", blockId: choice.block ?? CHAT_BLOCK_ID, messageText: choice.message, extra: extra(choice),
  });

  // 같은 단계에서 질문에 답만 했으면 지금 할 일을 한 줄로 다시 알려 줌 (긴 카드를 반복하지 않고, 답에 이미 그 말이 있으면 생략)
  const nudge = repeatStep && !reply.quiet ? STEP_NUDGE[step] : undefined;
  // 답에 이미 🙂가 있으면 안내 줄의 🙂는 뺌 (한 말풍선에 같은 이모지 두 번 없게)
  const reminder = nudge && !nudge.skip.test(reply.lead ?? "") ? (reply.lead?.includes("🙂") ? nudge.text.replace(/ 🙂$/, "") : nudge.text) : undefined;
  const lead = firstTurn && !greetOnCard ? [`${COUNSELOR_GREETING} 🙂`, reply.lead].filter(Boolean).join("\n") : [reply.lead, reminder].filter(Boolean).join("\n") || undefined;
  if (lead) outputs.push({ simpleText: { text: lead } });
  // 같은 단계에서 질문만 오갔다면 카드는 다시 띄우지 않고 버튼만 남김 (같은 카드 반복 방지)
  if (!repeatStep) {
    // 접수 뒤에는 '담당자와 카톡 상담'을 맨 앞에 — 눌러야 카카오톡 채널 채팅(담당자 화면)에 이 고객이 뜸
    const buttons = (step === "done"
      ? [operator(view.button), view.call && { label: "전화하기", action: "phone", phoneNumber: PHONE_NUMBER }]
      : [view.primary && choiceAction(view.primary), view.call && { label: "전화하기", action: "phone", phoneNumber: PHONE_NUMBER }, operator(view.button)]
    ).filter(Boolean).slice(0, 3);
    const card = { title: view.title, description: view.text, buttons };
    outputs.push(greetOnCard && view.text.length <= 230
      ? { basicCard: { ...card, thumbnail: COUNSELOR_PHOTO } }
      : { textCard: card });
  }

  // 카드에 이미 있는 버튼(사진 보내기 등)은 아래 빠른 답장에서 빼서 같은 버튼이 두 번 보이지 않게 함
  const onCard = !repeatStep ? view.primary?.pick : undefined;
  // 그만두겠다는 고객에게 지역·사진 고르기 버튼을 계속 보이면 붙잡는 셈 — 상태를 실은 "이어서 상담하기" 하나만 남김
  const resume: Choice = { label: "이어서 상담하기", message: "상담 이어가기", pick: "resume" };
  const quickReplies = (reply.stopped ? [resume] : view.choices.filter(choice => choice.pick !== reply.hidePick && choice.pick !== onCard)).map(choiceAction);
  return body(outputs, quickReplies, [lead, view.title, view.text].filter(Boolean).join("\n\n"));
}

function store(userId: string | null, c: Conversation): Promise<void> {
  saveConversation(userId, c);
  const saving = persistConversation(userId, { ...c });
  after(() => saving);
  return saving;
}

/*
 * 카톡은 낱말 중간에서도 줄을 바꿈 ("최/종 금액"). 좁은 화면(PC 카톡) 기준 카드 한 줄은 한글 17자,
 * 말풍선은 19자 남짓이라, 그보다 긴 줄은 먼저 문장마다 나누고, 그래도 길면 띄어쓰기 자리에서 나눔.
 * 나눌 자리는 쉼표·연결어미(-고, -면) 뒤를 가장 먼저, 조사 뒤를 그다음으로 고르고
 * "할 수", "한 장", "보내 주세요", "70~100만 원"처럼 붙어 읽히는 말은 떼지 않음.
 */
const FIT = { card: { max: 17, aim: 16 }, bubble: { max: 19.5, aim: 18 } } as const;
type Fit = (typeof FIT)[keyof typeof FIT];
const lineWidth = (line: string) =>
  [...line].reduce((n, ch) => n + (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch) ? 1 : /[\s.,·:;()'"!?‘’]/.test(ch) ? 0.3 : /[\x21-\x7e]/.test(ch) ? 0.55 : 1.2), 0);

/** 이 낱말 뒤에서 줄을 바꾸면 얼마나 어색한지 (작을수록 자연스러움) */
const breakCost = (word: string) =>
  /[,.]$/.test(word) ? 0
  : /(?:고|면|서|며|게|[는은인한할을]지|는데|지만|니까|도록|려고|려면|거나|든지)$/.test(word) || /^(?:뒤|후|때|전)(?:에|는|엔)?$/.test(word) ? 1
  : /(?:를|을|는|은|가|이|이나|에|에서|의|와|과|로|도|만|께|요)$/.test(word) ? 2
  : 10;

/** 받침이 ㄴ인 꾸밈말(불어난, 동의하신)인지 */
const modifier = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 === 4;
};

/** 떼면 어색한 말은 한 덩어리로 묶음 */
function phrases(line: string): string[] {
  return line.split(" ").reduce<string[]>((acc, word, i, all) => {
    const prev = acc.at(-1);
    const glue = prev !== undefined && (
      (/[\d만]$/.test(prev) && /^원/.test(word)) ||                       // 70~100만 원
      /^(?:수|것|거|때|줄)(?:가|를|을|는|은|이|도|만|에)?$/.test(word) ||       // 할 수, 볼 때
      (/(?:^| )(?:한|두|세|몇|이|그|각|첫)$/.test(prev)) ||                  // 한 장, 이 용도
      (/[을를]$/.test(prev) && /^(?:한|두|몇)$/.test(word) && /,$/.test(all[i + 1] ?? "")) || // 전체를 한 장,
      (/에$/.test(prev) && /^(?:따라|대해|관해|비해|맞춰)/.test(word)) ||           // 정도에 따라
      (/에$/.test(prev) && modifier(word)) ||                                // 물에 불어난
      (/[을를]$/.test(prev) && /^[가-힣][고면서]$/.test(word)) ||               // 위치를 보고
      (/[아어여해내려봐줘와워]$/.test(prev) && /^(?:주|드|두|보|놓|있)/.test(word)) // 보내 주세요, 찍어 보내
    );
    if (glue) acc[acc.length - 1] = `${prev} ${word}`;
    else acc.push(word);
    return acc;
  }, []);
}

/** 긴 줄을 자연스러운 자리에서 비슷한 길이로 나눔 */
function breakLine(line: string, fit: Fit): string {
  if (lineWidth(line) <= fit.max + 0.01) return line;
  const words = phrases(line);
  const widths = words.map(lineWidth);
  const n = words.length;
  let best: { cost: number; cuts: number[] } | null = null;
  // 어색한 자리에서 끊느니 한 줄 더 쓰는 편을 고름 — 줄 수·길이 차이·끊는 자리를 함께 따져 가장 자연스러운 조합
  const fewest = Math.max(2, Math.ceil(lineWidth(line) / fit.aim));
  for (let parts = fewest; parts <= Math.min(n, 4, fewest + 1); parts++) {
    const search = (start: number, left: number, cuts: number[]) => {
      if (left === 1) {
        const all = [...cuts, n];
        let from = 0;
        let cost = 0;
        const avg = lineWidth(line) / parts;
        for (const end of all) {
          const width = widths.slice(from, end).reduce((a, b) => a + b, 0) + 0.3 * (end - from - 1);
          if (width > fit.max + 0.01) return;
          cost += (width - avg) ** 2 / 20 + (end < n ? breakCost(words[end - 1]) : 0);
          from = end;
        }
        cost += (parts - fewest) * 5;
        if (!best || cost < best.cost) best = { cost, cuts };
        return;
      }
      for (let cut = start + 1; cut <= n - left + 1; cut++) search(cut, left - 1, [...cuts, cut]);
    };
    search(0, parts, []);
  }
  if (!best) return line;
  const { cuts } = best as { cost: number; cuts: number[] };
  return [0, ...cuts].map((from, i) => words.slice(from, [...cuts, n][i]).join(" ")).join("\n");
}

const fitText = (text: string, fit: Fit) =>
  text
    .split("\n")
    .flatMap(line => (lineWidth(line) > fit.max + 0.01 ? line.replace(/([.?!])\s+(?=\S)/g, "$1\n").split("\n") : [line]))
    .map(line => breakLine(line, fit))
    .join("\n");

function fitLines(output: Output): Output {
  const simple = output.simpleText as { text?: string } | undefined;
  if (simple?.text) return { ...output, simpleText: { ...simple, text: fitText(simple.text, FIT.bubble) } };
  for (const key of ["textCard", "basicCard"] as const) {
    const card = output[key] as { description?: string } | undefined;
    if (card?.description) return { ...output, [key]: { ...card, description: fitText(card.description, FIT.card) } };
  }
  return output;
}

function body(outputs: Output[], quickReplies: Output[], answer: string) {
  return {
    version: "2.0",
    template: { outputs: outputs.map(fitLines), ...(quickReplies.length ? { quickReplies } : {}) },
    data: { answer },
  };
}

/*
 * 사진이 오면 (개미홈케어처럼) 먼저 "확인하고 있어요"로 답하고, 사진을 읽은 뒤 콜백으로 본 답을 보냄.
 * 오픈빌더 블록에서 콜백을 켠 경우에만 callbackUrl이 옴 — 없으면 바로 다음 단계로 답함.
 */
function answerWithPhotoRead(callbackUrl: string, urls: string[], received: string, c: Conversation, userId: string | null, firstTurn: boolean, apiKey: string) {
  after(async () => {
    const deadline = Date.now() + 20_000;
    // 사진을 읽는 동안 접수함에도 사진과 함께 올림 — 고객이 번호 없이 상담원 채팅으로 넘어가도 접수가 남음
    const [read] = await Promise.all([
      readPhotos(urls, apiKey).catch(error => {
        console.error("KAKAO_CHATBOT_PHOTO_READ_ERROR", { reason: error instanceof Error ? error.name : "UnknownError" });
        return null;
      }),
      canFileIntake(c) ? saveIntake(c, null, deadline).catch(() => "failed") : null,
    ]);
    const reply = { lead: photoReadLead(read, c, received), refresh: true };
    // 판독 한 줄은 접수 메모에 참고로 남김 (고객이 고른 품목과 같을 때만)
    const observed = Boolean(read?.observation && read.item === c.service);
    if (observed && read) c.note = read.observation.slice(0, 120);
    await sendCallback(callbackUrl, skillResponse(reply, c, firstTurn, () => saveConversation(userId, c)), userId, c);
    if (observed && canFileIntake(c)) await saveIntake({ ...c }, null, deadline, false).catch(() => null);
  });
  return NextResponse.json({ version: "2.0", useCallback: true, data: { text: PHOTO_WAIT_TEXT } });
}

async function sendCallback(callbackUrl: string, payload: unknown, userId: string | null, c: Conversation) {
  await Promise.allSettled([
    fetch(callbackUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    }).then(res => {
      if (!res.ok) console.error("KAKAO_CHATBOT_CALLBACK_ERROR", { status: res.status });
    }),
    persistConversation(userId, { ...c }),
  ]);
}

/*
 * 번호를 받으면 고객 접수로 저장 — 사진을 받아 줄이는 데 몇 초 걸리므로 콜백이 있으면 "접수하고 있어요"로 먼저 답함.
 * 번호 자체는 상담 상태에 남기지 않음.
 */
function answerWithIntake(phone: string, name: string | null, c: Conversation, userId: string | null, firstTurn: boolean, callbackUrl: string | null) {
  const finish = async (deadline: number): Promise<Reply> => {
    const result = await saveIntake(c, phone, deadline, true, name).catch(() => "failed" as const);
    if (result === "failed") return { lead: INTAKE_FAILED_TEXT, handoff: true };
    c.submitted = true;
    c.photoUrls = [];
    c.note = null;
    c.questions = [];
    return {};
  };
  if (!callbackUrl) return finish(Date.now() + 3500).then(reply => respond(reply, c, userId, firstTurn));
  saveConversation(userId, c);
  after(async () => {
    const reply = await finish(Date.now() + 25_000);
    await sendCallback(callbackUrl, skillResponse(reply, c, firstTurn, () => saveConversation(userId, c)), userId, c);
  });
  return NextResponse.json({ version: "2.0", useCallback: true, data: { text: INTAKE_WAIT_TEXT } });
}

async function askAI(utterance: string, c: Conversation, apiKey: string, signal: AbortSignal): Promise<Reply> {
  // Common questions return before loading the SDK, including on cold starts.
  const { default: OpenAI } = await import("openai");
  signal.throwIfAborted();
  const openai = new OpenAI({ apiKey, maxRetries: 0, timeout: AI_RESPONSE_TIMEOUT_MS });
  const known = [
    c.service && `상담 품목: ${itemName(c)}`,
    c.service && c.service !== "other" && `품목 안내: ${services[c.service].overview} ${services[c.service].cost}`,
    c.areaLabel && `지역: ${c.areaLabel}`,
    c.photos > 0 && `사진 ${c.photos}장 받음`,
    c.noPhoto && "고객은 사진이 없음 — 사진 이야기를 하지 말 것",
    c.submitted && "이미 번호를 받아 접수를 마쳤음 — 번호·사진·지역을 다시 달라고 하지 말 것",
  ].filter(Boolean).join(", ");
  const response = await openai.responses.create({
    model: "gpt-4.1-mini",
    instructions: known ? `${SYSTEM_PROMPT}\n현재 상담 정보: ${known}` : SYSTEM_PROMPT,
    input: utterance,
    max_output_tokens: 300,
    // 답과 함께 고객이 말한 화제를 짧게 받아 둠 — 답이 걸러지면 "문짝 사이즈는 담당자가…"처럼 화제를 짚어 답함
    text: { format: { type: "json_schema", name: "lisa_reply", strict: true, schema: REPLY_SCHEMA } },
  }, { signal });
  const { answer: raw, topic: about, kind } = readReply(response.output_text);
  // 맞장구·"나중에 할게요"·다시 찾은 고객은 정해진 답으로 (화제를 짚은 "…도 전해 둘게요"가 어색해지는 말들)
  const routed = replyByKind(kind, c, utterance);
  if (routed) return routed;
  // 버튼은 카드 아래에 따로 뜨므로 "[사진 보내기]" 같은 글자 버튼과 인사말은 지움
  const text = raw
    .replace(/\[[^\]\n]{1,20}\]/g, "")
    .replace(/^안녕하세요[^\n.!?]*[.!?]?\s*/, "")
    .split("\n").map(line => line.trim())
    // 문장으로 끝나지 않는 짧은 줄("품목 고르기" 등)은 버튼 흉내라 뺌
    .filter(line => line && !(line.length <= 14 && !/[.!?요다]$/.test(line)))
    .join("\n");
  // 정해 둔 사실 밖의 일을 단정하거나 "모름"이라고 쓰면 정해진 답으로 — 담당자가 알려드린다·상담해 드린다는 말, 되묻는 말, 안전 안내만 씀
  if (!onlyDefers(text) || !staysOnTopic(text, [utterance, ...c.questions, c.service ? itemName(c) : ""].join(" "))) return fallback(c, utterance, about);
  // 묻지 않고 사정만 말했는데 "그건 담당자가 확인해서 알려드려요"로 답하면 엇나감 → 말한 내용을 짚어 받음
  if (!isQuestion(utterance) && /^그건\s/.test(text)) return fallback(c, utterance, about);
  // "유리 문짝도 바꿔 주세요?"에 "싱크대 문짝 교체는 담당자가 확인해서…" — 고른 품목을 주어로 미루면 엇나감
  const subject = /^([가-힣 ]{2,16}?)(?:은|는)\s담당자가/.exec(text)?.[1];
  if (subject && namesPickedItem(c, subject)) return fallback(c, utterance, about);
  // "사업자 계산서 발행돼요?"처럼 사진과 상관없는 질문에 "담당자가 사진을 보고 알려드려요"로 미루면 엇나감 → "확인해서"
  const nonVisual = /결제|계산서|영수증|카드|현금|할부|영상|출입|주차|요일|주말|공휴일|휴일|몇시|시간|날짜|예약|직원|사람|전화|번호|연락|보증|하자|엘리베이터|냄새|소음|먼지|아기|반려|강아지|고양이|부가세|세금/.test(utterance.replace(/\s+/g, ""));
  const answer = politeAnswer(nonVisual ? text.replace(/담당자가\s?사진을\s?보고\s/g, "담당자가 확인해서 ") : text, c);
  // Never cut off a sentence or its qualification to fit a Kakao bubble.
  return response.status === "completed" && answer && answer.length <= 220 ? { lead: answer } : fallback(c, utterance, about);
}

const REPLY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "answer", "topic"],
  properties: {
    kind: {
      type: "string",
      enum: ["question", "info", "agree", "later", "returning", "other"],
      description: "고객 말의 종류. question=무언가를 물음, info=가구 상태나 사정을 알려 줌, agree=네·알겠어요 같은 맞장구만 함, later=지금은 못 해서 나중에 하거나 가족과 상의하고 오겠다고 함, returning=전에 상담했던 고객이라고 함, other=그 밖",
    },
    answer: { type: "string", description: "고객에게 보낼 답. 위 규칙대로 한두 문장" },
    topic: { type: "string", description: "고객이 묻거나 말한 것을 가리키는 2~12자 명사구. 조사·동사 없이 (예: 문짝 사이즈, 배수관 물 떨어짐, 경첩 소리)" },
  },
};

/** AI 답(JSON)을 읽음 — 모양이 어긋나면 글 전체를 답으로 보고 화제는 비움 */
function readReply(output: string): { answer: string; topic: string; kind: string } {
  try {
    const data: unknown = JSON.parse(output);
    if (data && typeof data === "object" && typeof (data as { answer?: unknown }).answer === "string") {
      const { answer, topic, kind } = data as { answer: string; topic?: unknown; kind?: unknown };
      return { answer, topic: typeof topic === "string" ? topic : "", kind: typeof kind === "string" ? kind : "" };
    }
  } catch {
    // JSON이 아니면 아래에서 글 그대로 씀
  }
  return { answer: output, topic: "", kind: "" };
}

export async function POST(request: Request) {
  const started = Date.now();
  let c = newConversation();
  let userId: string | null = null;
  let firstTurn = true;
  // AI가 늦어 정해진 답을 쓸 때도 물음인지 사정인지 가려 답하도록 고객 말을 남겨 둠
  let said = "";
  try {
    const body: SkillRequest = await request.json();
    const value = body.userRequest?.utterance;
    const utterance = typeof value === "string" ? value.trim() : "";
    said = utterance;
    const id = body.userRequest?.user?.id;
    userId = typeof id === "string" && id.trim() ? id : null;
    const extra = body.action?.clientExtra?.consultation;
    c = await readConversation(userId, extra);
    const filedBefore = draftKey(c);
    // 버튼 상태가 이어지는지 확인용 — 내용은 남기지 않고 모양만 기록
    if (extra !== undefined && c.updatedAt === 0) console.warn("KAKAO_CHATBOT_EXTRA_IGNORED", { type: typeof extra });
    firstTurn = c.updatedAt === 0;
    const attached = countAttachedPhotos(body, utterance);
    // 버튼이 아니라 고객이 직접 쓴 말만 접수 메모용으로 남김 ("처음으로"는 아래에서 상태와 함께 지워짐)
    if (!attached && !c.submitted && typeof body.action?.clientExtra?.pick !== "string" && !readPhoneNumber(utterance)) {
      rememberQuestion(c, utterance);
    }
    const direct = answerTurn(body, utterance, attached, c);
    const apiKey = process.env.OPENAI_API_KEY;
    const callbackUrl = kakaoCallbackUrl(body);
    const photoUrls = attached ? extractPhotoUrls(body, utterance) : [];
    if (photoUrls.length && !c.submitted) rememberPhotos(c, photoUrls);
    // 접수 번호는 답하기 전에 정해 둠 — 버튼에 실린 상태로 다음 요청이 와도 같은 접수를 고침
    if (canFileIntake(c)) c.intakeId ??= randomUUID();
    // 사진 없는 차례에 상담 내용이 바뀌었으면 응답 뒤 접수함 내용도 고침 (사진은 사진 차례·번호 차례에만 올림)
    const updateDraft = () => {
      if (!canFileIntake(c) || draftKey(c) === filedBefore) return;
      const snapshot = { ...c, questions: [...c.questions], photoUrls: [...c.photoUrls] };
      after(() => saveIntake(snapshot, null, Date.now() + 8000, false).then(() => undefined));
    };
    if (direct?.submitPhone) return answerWithIntake(direct.submitPhone, readCustomerName(utterance), c, userId, firstTurn, callbackUrl);
    // 접수를 마친 뒤 온 사진은 접수에 붙지 않으므로 읽지 않고 담당자 채팅으로 안내함
    if (direct && callbackUrl && apiKey && photoUrls.length && !c.submitted) {
      // 받은 상태는 먼저 저장해 두어 판독 중에 온 다음 메시지도 이어지게 함
      saveConversation(userId, c);
      return answerWithPhotoRead(callbackUrl, photoUrls, direct.lead ?? "사진 잘 받았어요 👍", c, userId, firstTurn, apiKey);
    }
    updateDraft();
    if (direct) return respond(direct, c, userId, firstTurn, started);
    if (!apiKey) return respond(fallback(c, utterance), c, userId, firstTurn, started);

    // 카카오는 5초 안에 답을 받아야 함 — 상태를 불러오느라 쓴 시간을 빼고 AI에 남은 시간만 줌
    const signal = AbortSignal.timeout(Math.max(1200, Math.min(AI_RESPONSE_TIMEOUT_MS, REPLY_BUDGET_MS - (Date.now() - started))));
    const deadline = new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    return respond(await Promise.race([askAI(utterance, c, apiKey, signal), deadline]), c, userId, firstTurn, started);
  } catch (error) {
    console.error("KAKAO_CHATBOT_ERROR", { reason: error instanceof Error ? error.name : "UnknownError" });
    return respond(fallback(c, said), c, userId, firstTurn, started);
  }
}
