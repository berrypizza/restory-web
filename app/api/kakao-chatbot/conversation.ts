import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { REGIONS } from "@/lib/seo-regions";
import { isService, type Service } from "@/lib/consultation-services";

type Attachments = { attachments?: unknown; media?: unknown; image?: unknown };

export type SkillRequest = Attachments & {
  intent?: { name?: unknown };
  userRequest?: Attachments & {
    utterance?: unknown;
    block?: { name?: unknown };
    user?: { id?: unknown };
    params?: unknown;
    callbackUrl?: unknown;
  };
  action?: { params?: unknown; detailParams?: unknown; clientExtra?: { consultation?: unknown; pick?: unknown } };
};

// 다음 답에 필요한 것만 보관. 상세 주소, 전화번호는 담지 않음 — 지역은 이름만.
// 사진 주소는 접수함에 사진을 올리려고 최근 3장만 잠시 들고 있다가 올리면 지움 (카카오 사진 주소는 10분 뒤 만료).
// 고객이 직접 쓴 말은 접수 메모에 붙이려고 최근 4개(숫자는 가림)만 잠시 들고 있다가 접수하면 지움.
export type Item = Service | "other";
export type Step = "item" | "photo" | "area" | "confirm" | "phone" | "done";
export type Conversation = {
  service: Item | null;
  /** 목록에 없는 가구를 말했을 때 그 이름 (예: 식탁) — 기타 가구로 접수 */
  otherLabel: string | null;
  area: "metro" | "other" | "unknown" | null;
  areaLabel: string | null;
  photos: number;
  noPhoto: boolean;
  photoUrls: string[];
  /** 접수함에 이미 올린 사진 장수 (사진이 오면 번호 전에도 접수를 만듦) */
  filedPhotos: number;
  note: string | null;
  questions: string[];
  phoneAsked: boolean;
  submitted: boolean;
  intakeId: string | null;
  lastStep: Step | null;
  updatedAt: number;
};

export function newConversation(): Conversation {
  return { service: null, otherLabel: null, area: null, areaLabel: null, photos: 0, noPhoto: false, photoUrls: [], filedPhotos: 0, note: null, questions: [],
    phoneAsked: false, submitted: false, intakeId: null, lastStep: null, updatedAt: 0 };
}

export const isItem = (value: unknown): value is Item => value === "other" || isService(value);
const steps: readonly unknown[] = ["item", "photo", "area", "confirm", "phone", "done"];
const MAX_KEPT_PHOTOS = 3;
const MAX_QUESTIONS = 4;
const MAX_QUESTION_LENGTH = 80;
const isHttpUrl = (value: unknown): value is string => typeof value === "string" && value.length <= 700 && /^https?:\/\/\S+$/.test(value);
const isUuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);

const sessions = new Map<string, Conversation>();
const SESSION_TTL_MS = 30 * 60 * 1000;

/** 카카오가 버튼 extra를 돌려줄 때 객체를 JSON 문자열로, 숫자·참거짓을 문자열로 바꿔 줄 수 있음 — 원래 모양으로 되돌림 */
function normalize(value: unknown): unknown {
  let data = value;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch { return null; }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const raw = data as Record<string, unknown>;
  const nullable = (v: unknown) => (v === "null" || v === "" || v === undefined ? null : v);
  const num = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v);
  const bool = (v: unknown) => (v === "true" ? true : v === "false" ? false : v);
  const list = (v: unknown) => {
    if (v === undefined || v === null || v === "") return [];
    if (typeof v === "string") { try { return JSON.parse(v); } catch { return v; } }
    return v;
  };
  return {
    service: nullable(raw.service), otherLabel: nullable(raw.otherLabel) ?? null, area: nullable(raw.area), areaLabel: nullable(raw.areaLabel),
    photos: num(raw.photos), noPhoto: bool(raw.noPhoto), lastStep: nullable(raw.lastStep), updatedAt: num(raw.updatedAt),
    // 예전 형식으로 저장된 상태도 이어지도록 새 칸은 기본값으로 채움
    photoUrls: list(raw.photoUrls), filedPhotos: num(raw.filedPhotos) ?? 0, note: nullable(raw.note) ?? null, questions: list(raw.questions),
    phoneAsked: bool(raw.phoneAsked) ?? false, submitted: bool(raw.submitted) ?? false, intakeId: nullable(raw.intakeId) ?? null,
  };
}

function isRecent(value: unknown): value is Conversation {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<Conversation>;
  return typeof data.updatedAt === "number" && data.updatedAt <= Date.now()
    && Date.now() - data.updatedAt < SESSION_TTL_MS
    && (data.service === null || isItem(data.service))
    && (data.otherLabel === null || (typeof data.otherLabel === "string" && data.otherLabel.length <= 12))
    && (data.area === null || data.area === "metro" || data.area === "other" || data.area === "unknown")
    && (data.areaLabel === null || (typeof data.areaLabel === "string" && data.areaLabel.length <= 20))
    && typeof data.photos === "number" && Number.isInteger(data.photos) && data.photos >= 0 && data.photos < 100
    && typeof data.noPhoto === "boolean"
    && Array.isArray(data.photoUrls) && data.photoUrls.length <= MAX_KEPT_PHOTOS && data.photoUrls.every(isHttpUrl)
    && typeof data.filedPhotos === "number" && Number.isInteger(data.filedPhotos) && data.filedPhotos >= 0 && data.filedPhotos <= 6
    && (data.note === null || (typeof data.note === "string" && data.note.length <= 120))
    && Array.isArray(data.questions) && data.questions.length <= MAX_QUESTIONS
    && data.questions.every(q => typeof q === "string" && q.length <= MAX_QUESTION_LENGTH)
    && typeof data.phoneAsked === "boolean" && typeof data.submitted === "boolean"
    && (data.intakeId === null || isUuid(data.intakeId))
    && (data.lastStep === null || steps.includes(data.lastStep));
}

// 서버가 여러 대라 메모리만으로는 다음 메시지에서 상태를 잃을 수 있음 → DB에도 짧게 보관.
// 테이블이 아직 없거나 DB가 느리면 조용히 메모리·버튼 상태로만 이어감.
// 함수(vercel.json regions: icn1)와 DB 모두 서울이지만 새로 뜬 서버의 첫 연결은 느릴 수 있음 → 넉넉히 기다림 (AI는 남은 시간만 씀)
const DB_TIMEOUT_MS = 2000;
const sessionKey = (userId: string) => createHash("sha256").update(`restory-kakao:${userId}`).digest("hex");

function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

async function loadStored(userId: string): Promise<unknown> {
  const db = database();
  if (!db) return null;
  try {
    const { data, error } = await db.rpc("load_kakao_chat_session", { p_key: sessionKey(userId) })
      .abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS));
    return error ? null : data;
  } catch {
    return null;
  }
}

/** 메모리 · 버튼에 실린 상태 · DB 중 가장 최근 것을 씀 */
export async function readConversation(userId: string | null, buttonContext: unknown): Promise<Conversation> {
  const stored = userId ? await loadStored(userId) : null;
  const candidates = [normalize(buttonContext), userId ? sessions.get(userId) : undefined, normalize(stored)].filter(isRecent);
  const latest = candidates.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (!latest) return newConversation();
  const { service, otherLabel, area, areaLabel, photos, noPhoto, photoUrls, filedPhotos, note, questions, phoneAsked, submitted, intakeId, lastStep, updatedAt } = latest;
  return { service, otherLabel, area, areaLabel, photos, noPhoto, photoUrls: [...photoUrls], filedPhotos, note, questions: [...questions], phoneAsked, submitted, intakeId, lastStep, updatedAt };
}

export function saveConversation(userId: string | null, context: Conversation) {
  context.updatedAt = Date.now();
  fitState(context);
  if (!userId) return;
  sessions.delete(userId);
  sessions.set(userId, { ...context });
  if (sessions.size > 500) {
    const oldest = sessions.keys().next().value;
    if (oldest !== undefined) sessions.delete(oldest);
  }
}

/**
 * 응답을 보낸 뒤 DB에 저장 (응답 속도에 영향 없음).
 * 새로 뜬 서버의 첫 연결은 느릴 수 있어 넉넉히 기다리고, 실패하면 한 번 더 저장함 — 못 남기면 다음 말에서 처음 인사가 다시 나감
 */
export async function persistConversation(userId: string | null, context: Conversation) {
  const db = userId ? database() : null;
  if (!db || !userId) return;
  for (let attempt = 0; attempt < 2; attempt++) {
    // 다시 저장하기 전에 이 서버가 더 새 상태를 받았으면 옛 상태로 덮지 않음
    const newer = sessions.get(userId);
    if (attempt > 0 && newer && newer.updatedAt > context.updatedAt) return;
    try {
      const { error } = await db.rpc("save_kakao_chat_session", { p_key: sessionKey(userId), p_state: context })
        .abortSignal(AbortSignal.timeout(4000));
      if (!error) return;
    } catch {
      // 아래에서 한 번 더
    }
  }
  console.warn("KAKAO_CHATBOT_SESSION_SAVE_FAILED");
}

const metroNames = [...new Set([...REGIONS, "서울", "경기", "수도권", "고양", "하남", "성남", "분당",
  "용인", "수원", "안양", "안산", "화성", "평택", "남양주", "구리", "의정부"])];
const areaEnding = "(?=$|[\\s,.!?~]|시|도|군|구|에서|쪽|인데|입니다|예요|이에요|이요|요|지역|까지|은|는|에|으로|로)";
const metroArea = new RegExp(`(${metroNames.join("|")})${areaEnding}`);
const otherArea = new RegExp(`(제주|부산|대구|대전|광주광역시|울산|세종|강원|충청|충북|충남|경상|경북|경남|전라|전북|전남|강릉|청주|천안|전주|창원|그 외 지역)${areaEnding}`);

/** 지역 이름만 돌려줌 (예: 인천, 수원). 상세 주소는 읽지 않음 */
export function findArea(utterance: string): { kind: "metro" | "other"; label: string } | null {
  const other = otherArea.exec(utterance);
  if (other) return { kind: "other", label: other[1] };
  // "경기 고양"처럼 넓은 지역과 시·동이 같이 오면 더 구체적인 이름을 남김
  const broad = new Set(["서울", "경기", "인천", "수도권"]);
  const found = [...utterance.matchAll(new RegExp(metroArea.source, "g"))].map(match => match[1]);
  const label = found.find(name => !broad.has(name)) ?? found[0];
  return label ? { kind: "metro", label } : null;
}

export function isPhotoUrl(text: string) {
  // 카카오가 넘겨주는 사진 주소는 서명된 kakaocdn 주소라 확장자가 없을 수도 있음
  return /^https?:\/\/\S+\.(?:jpe?g|png|webp|heic)(?:[?#]\S*)?$/i.test(text)
    || /^https?:\/\/[\w.-]*kakaocdn\.net\/\S+$/i.test(text);
}

function containsImage(value: unknown, imageField = false): boolean {
  if (typeof value === "string") {
    const text = value.trim();
    // The secure-image plugin sends its parameters as a JSON string.
    if (text.startsWith("{") || text.startsWith("[")) {
      try { return containsImage(JSON.parse(text), imageField); } catch { return false; }
    }
    if (isPhotoUrl(text)) return true;
    return imageField && /^(?:https?:\/\/\S+|List\(https?:\/\/.+\)|[^\s/]+\.(?:jpe?g|png|webp|heic)|data:image\/[^,]+,.+)$/i.test(text);
  }
  if (Array.isArray(value)) return value.some(item => containsImage(item, imageField));
  if (!value || typeof value !== "object") return false;
  const fields = value as Record<string, unknown>;
  const isImage = imageField || fields.type === "image" || (typeof fields.mimeType === "string" && fields.mimeType.startsWith("image/"));
  return Object.entries(fields).some(([key, child]) =>
    containsImage(child, isImage || /^(?:image|images|photo|photos|secureimage|secureUrls|imageUrl)$/i.test(key)));
}

export function hasAttachedPhoto(body: SkillRequest, utterance: string) {
  return isPhotoUrl(utterance) || containsImage(body.action?.params)
    || containsImage(body.action?.detailParams) || containsImage(body.userRequest?.params)
    || containsImage(body.image, true) || containsImage(body.userRequest?.image, true)
    || containsImage([body.media, body.attachments, body.userRequest?.media, body.userRequest?.attachments]);
}

/** 보안 이미지 플러그인은 한 번에 여러 장(최대 10장)을 보냄 — 장수를 세고, 그 외 첨부는 1장으로 셈 */
export function countAttachedPhotos(body: SkillRequest, utterance: string): number {
  if (!hasAttachedPhoto(body, utterance)) return 0;
  const sources = [body.action?.params, body.action?.detailParams, body.userRequest?.params];
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    for (const value of Object.values(source as Record<string, unknown>)) {
      let data: unknown = value;
      if (typeof value === "string" && value.trim().startsWith("{")) {
        try { data = JSON.parse(value); } catch { continue; }
      }
      if (data && typeof data === "object" && "imageQuantity" in data) {
        const count = Number((data as { imageQuantity?: unknown }).imageQuantity);
        if (Number.isInteger(count) && count > 0) return Math.min(count, 10);
      }
    }
  }
  return 1;
}

/** 사진 주소를 모음 (보안 이미지 플러그인의 "List(url, url)" 포함) — 판독하고, 접수 때 넘길 최근 3장만 잠시 보관 */
export function extractPhotoUrls(body: SkillRequest, utterance: string): string[] {
  const urls = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      const text = value.trim();
      if (text.startsWith("{") || text.startsWith("[")) {
        try { visit(JSON.parse(text)); } catch { /* 일반 문자열 */ }
        return;
      }
      for (const match of text.matchAll(/https?:\/\/[^\s,()]+/g)) {
        if (isPhotoUrl(match[0]) || /secure|image|img|photo/i.test(match[0])) urls.add(match[0]);
      }
      return;
    }
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  if (isPhotoUrl(utterance.trim())) urls.add(utterance.trim());
  [body.action?.params, body.action?.detailParams, body.userRequest?.params, body.image,
    body.userRequest?.image, body.media, body.attachments, body.userRequest?.media, body.userRequest?.attachments].forEach(visit);
  return [...urls].slice(0, 10);
}

/** 카카오가 준 콜백 주소만 받음 (다른 곳으로 응답을 보내지 않도록) */
export function kakaoCallbackUrl(body: SkillRequest): string | null {
  const value = body.userRequest?.callbackUrl;
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(?:^|\.)kakao(?:enterprise)?\.com$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

/** 접수 때 함께 넘길 사진 주소를 최근 3장까지만 들고 있음 (DB 한 줄 2KB 제한 안에서) */
export function rememberPhotos(c: Conversation, urls: string[]) {
  const kept = [...c.photoUrls, ...urls.filter(isHttpUrl)].slice(-MAX_KEPT_PHOTOS);
  while (kept.length && JSON.stringify(kept).length > 1200) kept.shift();
  c.photoUrls = kept;
}

/** 고객이 직접 쓴 말을 접수 메모용으로 최근 4개까지 들고 있음. 전화번호·번지 같은 숫자는 가림 */
export function rememberQuestion(c: Conversation, utterance: string) {
  let text = utterance.replace(/\s+/g, " ").trim().replace(/\d(?:[\d\s().-]*\d){2,}/g, "***");
  if (text.replace(/[\s*]/g, "").length < 2) return;
  if (text.length > MAX_QUESTION_LENGTH) text = `${text.slice(0, MAX_QUESTION_LENGTH - 1)}…`;
  if (c.questions.at(-1) === text) return;
  c.questions = [...c.questions, text].slice(-MAX_QUESTIONS);
  fitState(c);
}

// DB 한 줄은 2KB 미만이어야 함 — 넘칠 것 같으면 오래된 고객 말부터 뺌 (한글은 글자당 3바이트)
function fitState(c: Conversation) {
  while (c.questions.length && Buffer.byteLength(JSON.stringify(c)) > 1700) c.questions = c.questions.slice(1);
}
