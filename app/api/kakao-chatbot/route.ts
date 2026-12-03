import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { SITE_URL } from "@/lib/landing-seo";
import { services } from "@/lib/consultation-services";
import { countAttachedPhotos, extractPhotoUrls, kakaoCallbackUrl, newConversation, persistConversation, readConversation, rememberPhotos, rememberQuestion, saveConversation, type Conversation, type SkillRequest, type Step } from "./conversation";
import { canFileIntake, readPhoneNumber, saveIntake } from "./intake";
import { answerTurn, CHAT_BLOCK_ID, COUNSELOR_GREETING, COUNSELOR_LABEL, fallback, itemName, nextStep, politeAnswer, PHONE_NUMBER, photoReadLead, stepView, type Choice, type Reply } from "./replies";
import { readPhotos } from "./vision";

export const runtime = "nodejs";
// 카카오에는 5초 안에 답함. 사진 판독은 응답 뒤 콜백으로 이어서 보내므로 함수 시간은 넉넉히 둠
export const maxDuration = 30;
const PHOTO_WAIT_TEXT = "확인하고 있어요 😊 잠시만 기다려 주세요.";
const INTAKE_WAIT_TEXT = "접수하고 있어요 😊 잠시만 기다려 주세요.";
const INTAKE_FAILED_TEXT = "접수 중 문제가 생겼어요. 카톡으로 바로 이어서 상담해 드릴게요.";

// 카카오는 5초 안에 답이 없으면 실패로 봄 — AI 답변은 3초까지만 기다리고 정해진 답으로 넘어감
const AI_RESPONSE_TIMEOUT_MS = 3000;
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
상부장이 떨어질 위험이 있으면 사용을 멈추고 장 아래를 피하도록 안내한다. 인사, 맺음말, 마크다운, 대괄호, 버튼 이름은 쓰지 않는다.`;

type Output = Record<string, unknown>;
/** 접수함에 올린 내용이 바뀌었는지 보는 값 */
const draftKey = (c: Conversation) => JSON.stringify([c.service, c.otherLabel, c.areaLabel, c.photos, c.noPhoto, c.note, c.questions]);

function respond(reply: Reply, c: Conversation, userId: string | null, firstTurn: boolean) {
  return NextResponse.json(skillResponse(reply, c, firstTurn, () => store(userId, c)));
}

/** 단계별 한 줄 안내 — 품목·사진·지역·번호 단계에서 다른 질문에 답한 뒤 붙임 */
const STEP_NUDGE: Partial<Record<Step, { skip: RegExp; text: string }>> = {
  item: { skip: /가구|품목|골라/, text: "고칠 가구를 아래에서 골라 주세요 🙂" },
  photo: { skip: /사진|📷/, text: "사진을 보내 주시면 바로 이어서 볼게요 🙂" },
  area: { skip: /지역|동네|어디/, text: "지역만 알려 주시면 바로 이어서 안내할게요 🙂" },
  confirm: { skip: /번호|사진/, text: "번호만 보내 주시면 바로 접수돼요 🙂" },
  phone: { skip: /번호|사진/, text: "번호만 보내 주시면 바로 접수돼요 🙂" },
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
  const repeatStep = c.lastStep === step && Boolean(reply.lead) && !((step === "confirm" || step === "item") && reply.refresh);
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
  const nudge = repeatStep ? STEP_NUDGE[step] : undefined;
  const reminder = nudge && !nudge.skip.test(reply.lead ?? "") ? nudge.text : undefined;
  const lead = firstTurn && !greetOnCard ? [`${COUNSELOR_GREETING} 🙂`, reply.lead].filter(Boolean).join("\n") : [reply.lead, reminder].filter(Boolean).join("\n") || undefined;
  if (lead) outputs.push({ simpleText: { text: lead } });
  // 같은 단계에서 질문만 오갔다면 카드는 다시 띄우지 않고 버튼만 남김 (같은 카드 반복 방지)
  if (!repeatStep) {
    const buttons = [
      view.primary && choiceAction(view.primary),
      view.call && { label: "전화하기", action: "phone", phoneNumber: PHONE_NUMBER },
      operator(view.button),
    ].filter(Boolean).slice(0, 3);
    const card = { title: view.title, description: view.text, buttons };
    outputs.push(greetOnCard && view.text.length <= 230
      ? { basicCard: { ...card, thumbnail: COUNSELOR_PHOTO } }
      : { textCard: card });
  }

  // 카드에 이미 있는 버튼(사진 보내기 등)은 아래 빠른 답장에서 빼서 같은 버튼이 두 번 보이지 않게 함
  const onCard = !repeatStep ? view.primary?.pick : undefined;
  const quickReplies = view.choices.filter(choice => choice.pick !== reply.hidePick && choice.pick !== onCard).map(choiceAction);
  return body(outputs, quickReplies, [lead, view.title, view.text].filter(Boolean).join("\n\n"));
}

function store(userId: string | null, c: Conversation) {
  saveConversation(userId, c);
  const snapshot = { ...c };
  after(() => persistConversation(userId, snapshot));
}

/*
 * 휴대폰 말풍선·카드 한 줄에는 한글 20자 남짓 들어가고, 카카오는 낱말 중간에서도 줄을 바꿈 ("최/종 금액").
 * 한 줄에 다 안 들어가는 문단은 문장마다 줄을 바꿔 낱말이 두 줄로 쪼개지지 않게 함.
 */
const LINE_FIT = 18;
const lineWidth = (line: string) =>
  [...line].reduce((n, ch) => n + (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(ch) ? 1 : /[\s.,·:;()'"!?‘’]/.test(ch) ? 0.3 : /[\x21-\x7e]/.test(ch) ? 0.55 : 1.2), 0);
const linePerSentence = (text: string) =>
  text.split("\n").map(line => (lineWidth(line) > LINE_FIT ? line.replace(/([.?!])\s+(?=\S)/g, "$1\n") : line)).join("\n");

function fitLines(output: Output): Output {
  const simple = output.simpleText as { text?: string } | undefined;
  if (simple?.text) return { ...output, simpleText: { ...simple, text: linePerSentence(simple.text) } };
  for (const key of ["textCard", "basicCard"] as const) {
    const card = output[key] as { description?: string } | undefined;
    if (card?.description) return { ...output, [key]: { ...card, description: linePerSentence(card.description) } };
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
function answerWithIntake(phone: string, c: Conversation, userId: string | null, firstTurn: boolean, callbackUrl: string | null) {
  const finish = async (deadline: number): Promise<Reply> => {
    const result = await saveIntake(c, phone, deadline).catch(() => "failed" as const);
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
  ].filter(Boolean).join(", ");
  const response = await openai.responses.create({
    model: "gpt-4.1-mini",
    instructions: known ? `${SYSTEM_PROMPT}\n현재 상담 정보: ${known}` : SYSTEM_PROMPT,
    input: utterance,
    max_output_tokens: 240,
  }, { signal });
  // 버튼은 카드 아래에 따로 뜨므로 "[사진 보내기]" 같은 글자 버튼과 인사말은 지움
  const text = response.output_text
    .replace(/\[[^\]\n]{1,20}\]/g, "")
    .replace(/^안녕하세요[^\n.!?]*[.!?]?\s*/, "")
    .split("\n").map(line => line.trim())
    // 문장으로 끝나지 않는 짧은 줄("품목 고르기" 등)은 버튼 흉내라 뺌
    .filter(line => line && !(line.length <= 14 && !/[.!?요다]$/.test(line)))
    .join("\n");
  // 사진을 보기 전에 "수리 가능합니다"처럼 확답하면 정해진 답으로 바꿈
  if (/(?:수리|교체|작업|보수|천갈이|리폼|시공|복원)(?:도|는|은)?\s?(?:가능합니다|가능해요|할 수 있습니다|할 수 있어요)/.test(text)) return fallback(c);
  const answer = politeAnswer(text, c);
  // Never cut off a sentence or its qualification to fit a Kakao bubble.
  return response.status === "completed" && answer && answer.length <= 220 ? { lead: answer } : fallback(c);
}

export async function POST(request: Request) {
  let c = newConversation();
  let userId: string | null = null;
  let firstTurn = true;
  try {
    const body: SkillRequest = await request.json();
    const value = body.userRequest?.utterance;
    const utterance = typeof value === "string" ? value.trim() : "";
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
    if (direct?.submitPhone) return answerWithIntake(direct.submitPhone, c, userId, firstTurn, callbackUrl);
    if (direct && callbackUrl && apiKey && photoUrls.length) {
      // 받은 상태는 먼저 저장해 두어 판독 중에 온 다음 메시지도 이어지게 함
      saveConversation(userId, c);
      return answerWithPhotoRead(callbackUrl, photoUrls, direct.lead ?? "사진 잘 받았어요 👍", c, userId, firstTurn, apiKey);
    }
    updateDraft();
    if (direct) return respond(direct, c, userId, firstTurn);
    if (!apiKey) return respond(fallback(c), c, userId, firstTurn);

    const signal = AbortSignal.timeout(AI_RESPONSE_TIMEOUT_MS);
    const deadline = new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
    return respond(await Promise.race([askAI(utterance, c, apiKey, signal), deadline]), c, userId, firstTurn);
  } catch (error) {
    console.error("KAKAO_CHATBOT_ERROR", { reason: error instanceof Error ? error.name : "UnknownError" });
    return respond(fallback(c), c, userId, firstTurn);
  }
}
