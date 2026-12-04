import { createClient } from "@supabase/supabase-js";
import { findService } from "@/lib/consultation-services";
import { MAX_INTAKE_PHOTOS, MAX_PHOTO_BYTES, MAX_THUMB_BYTES, type IntakePhoto } from "@/lib/intake-photos";
import { findArea, isPhotoUrl, type Conversation } from "./conversation";
import { itemLabel } from "./replies";

/*
 * 카카오톡 상담을 고객 접수(/admin/intake)로 넘김 — 카카오 전용 함수(save_kakao_intake)로 번호 없이도 먼저 올리고 나중에 채움.
 * 사진은 카카오 주소에서 받아 접수 양식과 같은 크기(본 사진 440KB, 미리보기 22KB 이하 JPEG)로 줄여 함께 넣음.
 */

/** 휴대폰·일반 전화번호만 숫자로 돌려줌 (+82 포함). "01012345678 김희숙"처럼 이름이 붙어도 번호만 읽음 */
export function readPhoneNumber(utterance: string): string | null {
  const compact = utterance.replace(/[\s\-().]/g, "");
  // 번호 앞뒤에는 이름이나 "번호는", "으로 연락주세요" 정도의 짧은 말만 (긴 문장 속 숫자는 번호로 보지 않음)
  const match = /^[가-힣:]{0,10}(\+?82)?(\d{8,11})[가-힣,]{0,16}$/.exec(compact);
  if (!match) return null;
  const digits = match[1] ? `0${match[2].replace(/^0/, "")}` : match[2];
  // 010은 11자리, 011·016~019는 10~11자리 — "010 123 456"처럼 모자란 번호는 받지 않음
  if (/^01/.test(digits) && !/^(?:010\d{8}|01[16-9]\d{7,8})$/.test(digits)) return null;
  return /^(?:0[1-9]\d{7,9}|050\d{9})$/.test(digits) ? digits : null;
}

/**
 * 번호와 함께 적은 이름 ("010-1234-5678 홍길동", "홍길동입니다 01012345678") — 접수함 이름으로 씀.
 * 담당자가 카카오톡 채널 채팅에서 같은 고객을 찾을 수 있게 함. 이름이 아닌 말이면 null
 */
export function readCustomerName(utterance: string): string | null {
  const rest = utterance
    .replace(/\+?\d[\d\s\-().]{6,}\d/g, " ")
    .replace(/(?:제|저의|내)?\s?(?:이름|성함)(?:은|는|이|:)?/g, " ")
    .replace(/(?:전화번호|번호|연락처|휴대폰|핸드폰)(?:는|은|가|:)?/g, " ")
    .replace(/(?:입니다|이에요|예요|에요|이요|요|님|으로|로|연락\s?주세요|주세요|부탁(?:드려요|드립니다|해요))(?=[\s,.!~]|$)/g, " ")
    .replace(/[,.:!~]/g, " ").trim();
  const words = rest.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 3) return null;
  // 이름처럼 보이는 낱말이 딱 하나이고, 나머지는 "오후에", "부천", "7시"처럼 이름이 아닌 게 분명할 때만 이름으로 씀
  const names = words.filter(looksLikeName);
  if (names.length !== 1 || words.some(word => word !== names[0] && !notAName(word))) return null;
  return names[0];
}

/** 흔한 성씨 (두 글자 성 포함) — 성으로 시작하지 않는 말("좋아", "리스토리")은 이름으로 보지 않음 */
const SURNAME = /^(?:남궁|황보|제갈|선우|사공|서문|독고|동방)[가-힣]{1,2}$|^[김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국어은편용예경봉사부가복태목형피두감음빈동온호범좌팽승간상시갈단견당화창옹순종풍독엽판근묵운개학][가-힣]{1,3}$/;
/** 성씨로 시작하지만 이름이 아닌 말 (낱말 전체가 같을 때만 — "이상민", "전지현", "정도윤" 같은 이름은 그대로 둠) */
const NOT_NAME_WORD = /^(?:감사(?:합니다|해)?|부탁|연락|전화|문자|카톡|여기|이거|이것|이건|이제|이따|이번|이상해|이쪽|고객|사장|대표|선생|기사|아내|남편|엄마|아빠|와이프|회사|사무실|지금|빨리|급해|문의|견적|수리|정말|정도|진짜|조금|안녕(?:하세)?|안돼|안되|안해|우와|하하|허허|호호|오케이|저도|저는|제가|나도|우리|여보|한번|방금|고마워|고민|도와|전부|모두|모름|상관없|언제|아무|확인|부재중?|문제|고장|성공|하나|소파|장롱|상판|문짝|방문|서랍|선반|가죽|원목|마루|신발장|화장대)$/;
/** 시간을 말하는 낱말 ("오후에", "저녁쯤", "주말에") */
const TIME_WORD = /^(?:오전|오후|저녁|아침|점심|낮|밤|새벽|주말|평일|내일|오늘|모레|이따|나중|지금|퇴근|이번|다음|언제든|아무때나|이후|이전|전|후|쯤|정도|시|분|바로)(?:에|에는|쯤|부터|까지|이후|중|에나|후|전)?$/;
const ENDS_LIKE_PHRASE = /(?:에|에서|까지|부터|쯤|쪽|께|해|돼|되|줘|요|다|어|드려|드림|바람|니다)$/;

function looksLikeName(word: string) {
  return /^[가-힣]{2,4}$/.test(word) && SURNAME.test(word) && !NOT_NAME_WORD.test(word) && !TIME_WORD.test(word)
    && !ENDS_LIKE_PHRASE.test(word) && !isPlace(word) && !findService(word);
}

/** "부천", "김포시"처럼 지역 이름으로 시작하는 낱말 ("이광명"처럼 이름 속에 지역 이름이 끼어 있는 건 제외) */
function isPlace(word: string) {
  const label = findArea(word)?.label;
  return Boolean(label && word.startsWith(label));
}

/** 이름 옆에 붙어도 되는 말 — 시간, 지역, 숫자, "연락", "사장님" 같은 말 ("강아지 있어요"의 "있어" 같은 말이 섞이면 이름으로 보지 않음) */
function notAName(word: string) {
  return /\d/.test(word) || TIME_WORD.test(word) || NOT_NAME_WORD.test(word) || isPlace(word);
}

/** 숫자가 여러 개 섞여 번호를 적으려 한 것처럼 보이는지 (다시 물을 때만 씀) */
export const looksLikePhoneAttempt = (utterance: string) => (utterance.match(/\d/g)?.length ?? 0) >= 7;

type Sharp = typeof import("sharp");

async function loadSharp(): Promise<Sharp | null> {
  try {
    return (await import("sharp")).default;
  } catch {
    return null;
  }
}

async function encode(sharp: Sharp, source: Buffer, maxSide: number, limit: number) {
  let side = maxSide;
  for (let attempt = 0; attempt < 6; attempt++) {
    const output = await sharp(source).rotate()
      .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: attempt ? 78 : 86, mozjpeg: true })
      .toBuffer();
    if (output.length <= limit) return output.toString("base64");
    side = Math.round(side * 0.78);
  }
  return null;
}

async function preparePhoto(url: string, sharp: Sharp, signal: AbortSignal): Promise<IntakePhoto | null> {
  // 카카오 사진 주소만 받음 (다른 서버로 요청을 보내지 않도록)
  if (!isPhotoUrl(url) || !/^https?:\/\/[\w.-]*kakaocdn\.net\//i.test(url)) return null;
  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  const size = Number(response.headers.get("content-length"));
  if (size > 20_000_000) return null;
  const source = Buffer.from(await response.arrayBuffer());
  if (!source.length || source.length > 20_000_000) return null;
  const [image, thumbnail] = await Promise.all([
    encode(sharp, source, 1800, MAX_PHOTO_BYTES - 8_000),
    encode(sharp, source, 240, MAX_THUMB_BYTES - 1_000),
  ]);
  return image && thumbnail ? { image, thumbnail } : null;
}

async function preparePhotos(urls: string[], deadline: number) {
  const wanted = urls.slice(0, MAX_INTAKE_PHOTOS);
  if (!wanted.length) return [];
  const sharp = await loadSharp();
  if (!sharp) return [];
  const signal = AbortSignal.timeout(Math.max(500, deadline - Date.now()));
  const results = await Promise.allSettled(wanted.map(url => preparePhoto(url, sharp, signal)));
  return results.flatMap(result => (result.status === "fulfilled" && result.value ? [result.value] : []));
}

export type IntakeResult = "ok" | "failed";

/** 번호 전에도 접수함에 올릴지 — 사진이 왔거나, 사진 없이 품목과 지역까지 말했을 때 */
export const canFileIntake = (c: Conversation) =>
  !c.submitted && (c.photos > 0 || (Boolean(c.service) && c.noPhoto && Boolean(c.area)));

/** 접수에 넣는 메모 — 번호가 없으면 카카오톡 채팅으로 이어 가라고 적음 */
function intakeNotes(c: Conversation, phone: string | null, uploaded: number) {
  const missing = Math.max(0, Math.min(c.photos, MAX_INTAKE_PHOTOS) - uploaded);
  return [
    "카카오톡 챗봇 상담으로 접수",
    // 챗봇과만 나눈 대화는 채널 채팅 목록에 뜨지 않음 — 고객이 '담당자와 카톡 상담'(상담원 연결)을 눌러야 카톡 이름으로 뜸
    phone ? "카톡으로 상담하려면: 고객이 챗봇의 '담당자와 카톡 상담'을 누르면 카카오톡 채널 채팅에 떠요. 안 보이면 남긴 번호로 연락해 주세요."
      : "아직 번호를 남기지 않았어요. 고객이 챗봇의 '담당자와 카톡 상담'을 눌러야 카카오톡 채널 채팅에 떠요.",
    c.service === "other" && c.otherLabel ? `가구 종류: ${c.otherLabel} (고객이 말한 이름)` : "",
    c.photos ? `고객이 보낸 사진 ${c.photos}장` : c.noPhoto ? "사진 없음 (고객이 사진 준비가 어렵다고 함)" : "",
    missing ? `사진 ${missing}장은 불러오지 못했어요 — 카카오톡 채팅에서 확인해 주세요.` : "",
    c.note ? `사진 판독 참고: ${c.note}` : "",
    !c.areaLabel ? "지역은 아직 몰라요. 연락할 때 확인해 주세요."
      : c.area === "unknown" ? "지역은 고객이 적은 동네 이름이에요. 상세 주소는 연락할 때 확인해 주세요." : "상세 주소는 연락할 때 확인해 주세요.",
    // 고객이 챗봇에 직접 쓴 말 (숫자는 *** 로 가려짐) — 메모가 길면 이 부분이 잘림
    c.questions.length ? `\n고객이 쓴 말:\n${c.questions.map(q => `· ${q}`).join("\n")}` : "",
  ].filter(Boolean).join("\n").slice(0, 800);
}

/*
 * 접수 저장 — 같은 접수 번호로 여러 번 부름. 사진이 오면 번호 없이 먼저 접수함에 올리고, 번호를 받으면 같은 접수에 채움.
 * withPhotos면 들고 있는 사진을 이어 붙이고 성공하면 상태에서 지움. deadline(ms 시각)까지 사진을 못 받으면 사진 없이 저장함.
 */
export async function saveIntake(c: Conversation, phone: string | null, deadline: number, withPhotos = true, name: string | null = null): Promise<IntakeResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !c.intakeId) return "failed";

  // 사진 처리에 시간을 다 쓰지 않도록 저장할 시간(1.5초)은 남겨 둠
  const room = Math.max(0, MAX_INTAKE_PHOTOS - c.filedPhotos);
  const photos = withPhotos && room ? await preparePhotos(c.photoUrls.slice(0, room), deadline - 1500).catch(() => []) : [];
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const args = {
    p_id: c.intakeId,
    p_phone: phone,
    p_address: (c.areaLabel ?? "지역 확인 필요").slice(0, 250),
    p_item: c.service ? itemLabel(c.service) : "품목 확인 필요",
    p_notes: intakeNotes(c, phone, c.filedPhotos + photos.length),
    p_photos: photos,
  };
  const call = (withName: boolean) => db.rpc("save_kakao_intake", withName && name ? { ...args, p_name: name } : args)
    .abortSignal(AbortSignal.timeout(Math.max(1000, deadline - Date.now())));
  let { error } = await call(true);
  // 이름 칸(p_name)이 DB에 아직 없으면 이름 없이 다시 저장 — 접수는 놓치지 않음
  if (error && name && error.code === "PGRST202") ({ error } = await call(false));
  if (error) {
    console.error("KAKAO_CHATBOT_INTAKE_ERROR", { code: error.code, withPhone: Boolean(phone) });
    return "failed";
  }
  if (withPhotos) {
    c.filedPhotos += photos.length;
    c.photoUrls = [];
  }
  return "ok";
}
