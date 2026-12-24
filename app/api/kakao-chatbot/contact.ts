import { findService } from "@/lib/consultation-services";
import { findArea } from "./conversation";

/*
 * 고객이 챗봇에 적은 연락처·이름 알아보기.
 * 챗봇은 접수함에 저장하지 않음 — 연락처는 담당자가 채팅에서 여쭤보고(고객이 먼저 적기도 함), 번호 자체는 상태에도 남기지 않음.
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

/** 번호와 함께 적은 이름 ("010-1234-5678 홍길동", "홍길동입니다 01012345678"). 이름이 아닌 말이면 null */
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

/** 증상으로 남길 말에서 연락처 덩어리(번호와 바로 앞뒤의 이름)를 뺌 — "김지수 010-1234-5678 상판에 금이 갔어요" → "상판에 금이 갔어요" */
export function withoutContact(utterance: string) {
  return utterance
    .replace(/(?:(?<![가-힣])([가-힣]{2,4})\s*)?\+?\d[\d\s\-().]{6,}\d(?:\s*([가-힣]{2,4})(?![가-힣]))?/g, (_all, before?: string, after?: string) =>
      [before && !looksLikeName(before) ? before : "", after && !looksLikeName(after) ? after : ""].filter(Boolean).join(" "))
    .replace(/\s+/g, " ").trim();
}
