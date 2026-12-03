import { createClient } from "@supabase/supabase-js";
import { MAX_INTAKE_PHOTOS, MAX_PHOTO_BYTES, MAX_THUMB_BYTES, type IntakePhoto } from "@/lib/intake-photos";
import { isPhotoUrl, type Conversation } from "./conversation";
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
    phone ? "" : "아직 번호를 남기지 않았어요 — 카카오톡 채널 채팅에서 접수 시각의 대화를 찾아 이어서 상담해 주세요.",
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
export async function saveIntake(c: Conversation, phone: string | null, deadline: number, withPhotos = true): Promise<IntakeResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !c.intakeId) return "failed";

  // 사진 처리에 시간을 다 쓰지 않도록 저장할 시간(1.5초)은 남겨 둠
  const room = Math.max(0, MAX_INTAKE_PHOTOS - c.filedPhotos);
  const photos = withPhotos && room ? await preparePhotos(c.photoUrls.slice(0, room), deadline - 1500).catch(() => []) : [];
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { error } = await db.rpc("save_kakao_intake", {
    p_id: c.intakeId,
    p_phone: phone,
    p_address: (c.areaLabel ?? "지역 확인 필요").slice(0, 250),
    p_item: c.service ? itemLabel(c.service) : "품목 확인 필요",
    p_notes: intakeNotes(c, phone, c.filedPhotos + photos.length),
    p_photos: photos,
  }).abortSignal(AbortSignal.timeout(Math.max(1000, deadline - Date.now())));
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
