"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Job } from "../lib/types";
import { getSupabase } from "../lib/utils";
import FunnelPicture from "./FunnelPicture";
import {
  BEFORE_LABEL, buildView, count, percent, PERIOD_LABEL, PERIODS, shortDay, spanOf, type FunnelView, type Period, type RawReport, type Row,
} from "./report";
import s from "./funnel.module.css";

type Loaded = { view: FunnelView; first: string | null; live: string | null };

const GOAL_NAMES = [["kakao", "카톡"], ["phone", "전화"], ["request", "사진 접수"]] as const;

const kstDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });

function rangeText(period: Period, first: string | null) {
  const { from, to } = spanOf(period);
  if (period === "today") return `${shortDay(to)} 지금까지`;
  if (period === "yesterday") return shortDay(to);
  if (period === "all") return first ? `${shortDay(first)}부터 지금까지` : "지금까지";
  return `${shortDay(from)} ~ ${shortDay(to)}`;
}

function Rows({ title, rows, split }: { title: string; rows: Row[]; split?: boolean }) {
  const [open, setOpen] = useState(false);
  const top = Math.max(1, ...rows.map(row => row.visits));
  const shown = open ? rows : rows.slice(0, 7);
  return (
    <section className={s.panel}>
      <h2>{title}</h2>
      <ul className={s.rows}>
        {shown.map(row => (
          <li key={row.id} data-group={row.group}>
            <div className={s.rowLine}>
              <strong>{row.label}</strong>
              <span className={s.people}>{count(row.visits)}명</span>
              <span className={s.contacts} data-some={row.contacts > 0 || undefined}>
                상담 {count(row.contacts)}{row.contacts > 0 && percent(row.contacts, row.visits) && <small>{percent(row.contacts, row.visits)}</small>}
              </span>
            </div>
            <i className={s.bar} aria-hidden="true"><i style={{ width: `${Math.max(1, (row.visits / top) * 100)}%` }} /></i>
            {split && row.parts.some(part => part.label) && (
              <ul className={s.parts}>
                {row.parts.map(part => (
                  <li key={part.label}>
                    <span>{part.label || (row.id === "youtube" ? "어느 영상인지 모름" : "소재 기록 없음")}</span><span>{count(part.visits)}명 · 상담 {count(part.contacts)}</span>
                    {row.id === "youtube" && <small>{[`처음 본 곳 ${part.pages.join(", ")}`, ...GOAL_NAMES.filter(([key]) => part[key] > 0).map(([key, name]) => `${name} ${count(part[key])}`)].join(" · ")}</small>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {rows.length > 7 && <button type="button" className={s.more} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "접기" : `${rows.length - 7}곳 더 보기`}</button>}
    </section>
  );
}

export default function FunnelDesk({ jobs }: { jobs: Job[] | null }) {
  const [period, setPeriod] = useState<Period>("week");
  const [loaded, setLoaded] = useState<Partial<Record<Period, Loaded>>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async (target: Period) => {
    const turn = ++latest.current;
    setBusy(true);
    setFailed(false);
    const span = spanOf(target);
    try {
      const { data, error } = await getSupabase().rpc("site_funnel_report", {
        p_from: span.from, p_to: span.to, p_before_from: span.beforeFrom, p_before_to: span.beforeTo,
      });
      if (error) throw error;
      const raw = data as RawReport;
      // 오늘은 하루가 안 끝나 늘 줄어 보이므로 ▲▼를 붙이지 않는다. 앞 기간 기록이 다 있을 때만 견준다
      const compare = target !== "today" && target !== "all" && Boolean(raw.first && span.beforeFrom && raw.first <= span.beforeFrom);
      setLoaded(previous => ({ ...previous, [target]: { view: buildView(raw, compare), first: raw.first, live: raw.live } }));
    } catch {
      if (turn === latest.current) setFailed(true);
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(period), 0);
    return () => window.clearTimeout(timer);
  }, [load, period]);

  const current = loaded[period];
  const span = spanOf(period);
  const from = period === "all" ? current?.first ?? span.from : span.from;
  const booked = jobs?.filter(job => !job.is_aftercare && kstDay(job.created_at) >= from && kstDay(job.created_at) <= span.to).length;

  return (
    <div className={s.desk}>
      <div className={s.head}>
        <div className={s.periods} role="group" aria-label="기간">
          {PERIODS.map(id => <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}>{PERIOD_LABEL[id]}</button>)}
        </div>
        <p className={s.range}>
          {rangeText(period, current?.first ?? null)}
          <button type="button" onClick={() => void load(period)} disabled={busy}>{busy ? "불러오는 중…" : "새로고침"}</button>
        </p>
      </div>

      {failed && <div className={s.failed} role="alert"><p>유입 숫자를 불러오지 못했어요. 연결을 확인하고 다시 눌러 주세요.</p><button type="button" onClick={() => void load(period)}>다시 시도</button></div>}
      {!current && !failed && <div className={s.skeleton} role="status"><span>유입 숫자를 불러오는 중…</span></div>}
      {current && (
        <div className={s.columns} data-busy={busy || undefined}>
          <section className={s.card} aria-label="어디서 어디로">
            <FunnelPicture key={period} view={current.view} beforeLabel={BEFORE_LABEL[period]} />
            {current.view.quiet && (
              <p className={s.quiet}><b>{current.view.quiet.label}</b>에 광고 말고도 {count(current.view.quiet.visits)}명이 왔는데 상담이 0명이에요. 평소 비율이면 {count(current.view.quiet.expected)}명쯤 눌렀을 숫자예요.</p>
            )}
            {booked !== undefined && (
              <p className={s.booked}><span>같은 기간에 새로 등록한 작업</span><b>{count(booked)}건</b><small>전화·소개로 온 손님도 들어 있어요. A/S는 빼고 세요.</small></p>
            )}
          </section>
          <div className={s.lists}>
            <Rows key={`from-${period}`} title="어디서 왔나" rows={current.view.sources} split />
            <Rows key={`page-${period}`} title="처음 본 페이지" rows={current.view.landings} />
            <details className={s.rules}>
              <summary>어떻게 세나요?</summary>
              <ul>
                <li>하루에 기기 한 대를 1명으로 세요. 같은 사람이 이틀 오면 2명이에요.</li>
                <li>상담은 카톡·전화·사진 접수 버튼을 누른 사람이에요. 실제로 말을 건 사람 수와는 달라요. 두 가지를 다 누르면 양쪽에 들어가요.</li>
                <li>광고나 검색으로 온 손님이 30일 안에 직접 다시 오면 처음 온 길로 세요.</li>
                <li>유튜브는 영상마다 다른 링크(예: /y/upper-0829)로 나눠 세요. 쇼츠 설명란 주소는 눌리지 않아서, 쇼츠를 보고 온 손님은 거의 채널 프로필 링크로 들어와요.</li>
                <li>새 영상 링크는 /y/ 뒤에 주제와 올린 날짜를 쓰면 바로 돼요. door(문짝) · upper(상부장) · sofa(소파) · chair(의자) · table(테이블), 예: /y/door-0105</li>
                <li>관리자에 로그인한 우리 기기, 로봇, 해외 접속은 세지 않아요.</li>
                {current.live && <li>{shortDay(current.live)} 전 기록은 방문 분석에서 옮겨 온 숫자예요. 직접 온 손님의 첫 페이지와 광고 소재는 남아 있지 않아요.</li>}
              </ul>
            </details>
          </div>
        </div>
      )}
    </div>
  );
}
