"use client";

import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { channelBox, CONTACT, fit, goalBox, HEIGHT, layoutRibbons, LEFT, pageBox, SITE, textWidth, type Box } from "./geometry";
import { count, percent, type Channel, type Count, type FunnelView, type Node } from "./report";
import s from "./funnel.module.css";

// 띠 굵기 = 사람 수, 띠 색 = 들어온 길. 칸을 누르면 그 칸에 닿은 길만 진해지고 아래 설명이 바뀐다.

const ICON: Record<Channel, ReactNode> = {
  ad: <path d="M4 10v4h3l8 4.5v-13L7 10H4zM18.5 9.5a4 4 0 0 1 0 5" />,
  naver: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21" /></>,
  insta: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none" /></>,
  youtube: <><rect x="2" y="4.5" width="20" height="15" rx="4.5" /><path d="M10 8.8v6.4l5.4-3.2z" fill="currentColor" stroke="none" /></>,
  etc: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
};
const goals = [
  { key: "phone", label: "전화" },
  { key: "request", label: "사진 접수" },
  { key: "kakao", label: "카톡" },
] as const;

function Badge({ box, now, was }: { box: Box; now: number; was: number | undefined }) {
  if (was === undefined || was === now) return null;
  const text = `${now > was ? "▲" : "▼"}${count(Math.abs(now - was))}`;
  const w = textWidth(text, 12) + 12;
  return (
    <g className={s.badge} data-up={now > was || undefined} aria-hidden="true">
      <rect x={box.x + box.w - w + 2} y={box.y - 9} width={w} height="19" rx="9.5" />
      <text x={box.x + box.w - w / 2 + 2} y={box.y + 5} textAnchor="middle">{text}</text>
    </g>
  );
}

export default function FunnelPicture({ view, beforeLabel }: { view: FunnelView; beforeLabel: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const ribbons = useMemo(() => layoutRibbons(view, selected), [view, selected]);
  const { site, channels, pages, flows } = view;
  const left = Math.max(0, site.visits - site.contacts);
  const was = (node: Node, key: keyof Count) => node.was?.[key];
  const wasLeft = site.was ? Math.max(0, site.was.visits - site.was.contacts) : undefined;

  const button = (id: string, label: string) => ({
    role: "button" as const, tabIndex: 0, "aria-pressed": selected === id, "aria-label": label,
    onClick: () => setSelected(value => (value === id ? null : id)),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      setSelected(value => (value === id ? null : id));
    },
  });
  const dim = (id: string) => (!selected || selected === id || selected === "site" ||
    flows.some(flow => flow.n > 0 && ((flow.from === selected && flow.to === id) || (flow.to === selected && flow.from === id))) ? undefined : true);

  const cell = (node: Node, box: Box, icon?: ReactNode) => {
    const inset = box.w > 80 ? 9 : 7, contact = `상담 ${count(node.contacts)}명`;
    return (
      <g key={node.id} className={s.cell} data-kind={node.id} data-dim={dim(node.id)} data-zero={node.visits === 0 || undefined}
        {...button(node.id, `${node.label} ${count(node.visits)}명, ${contact}`)}>
        <rect className={s.frame} x={box.x} y={box.y} width={box.w} height={box.h} rx="13" />
        {icon && <g className={s.icon} transform={`translate(${box.x + inset - 1} ${box.y + 9}) scale(.66)`}>{icon}</g>}
        <text className={s.name} x={box.x + inset} y={box.y + (icon ? 41 : 21)} style={{ fontSize: fit(node.label, box.w - inset - 5, 13.5) }}>{node.label}</text>
        <text className={s.number} x={box.x + inset} y={box.y + (icon ? 67 : 46)} style={{ fontSize: fit(`${count(node.visits)}명`, box.w - inset * 2, 23, 14) }}>
          {count(node.visits)}<tspan className={s.unit}>명</tspan>
        </text>
        <text className={s.sub} data-contact={node.contacts > 0 || undefined} x={box.x + inset} y={box.y + (icon ? 86 : 64)} style={{ fontSize: fit(contact, box.w - inset - 4, 12.5) }}>{contact}</text>
      </g>
    );
  };

  const channel = channels.find(node => node.id === selected), page = pages.find(node => node.id === selected);
  const names = Object.fromEntries([...channels, ...pages].map(node => [node.id, node.label]));
  const into = (id: string) => flows.filter(flow => flow.to === id && flow.n > 0).sort((a, b) => b.n - a.n).map(flow => `${names[flow.from]} ${count(flow.n)}`).join(" · ");
  const outOf = (id: string) => flows.filter(flow => flow.from === id && flow.n > 0).sort((a, b) => b.n - a.n).map(flow => `${names[flow.to]} ${count(flow.n)}`).join(" · ");
  const pressed = (sum: Count) => <>상담 버튼 <b>{count(sum.contacts)}명</b>{sum.contacts > 0 && percent(sum.contacts, sum.visits) && ` (${percent(sum.contacts, sum.visits)})`}</>;
  const videos = channel?.id === "youtube" && view.sources.find(row => row.id === "youtube")?.parts.filter(part => part.label).slice(0, 3).map(part => `${part.label} ${count(part.visits)}`).join(" · ");
  let caption: ReactNode;
  if (site.visits === 0) caption = "이 기간에는 아직 기록이 없어요.";
  else if (channel) caption = <><b>{channel.label}</b>에서 <b>{count(channel.visits)}명</b> → {pressed(channel)}<br />처음 본 곳: {outOf(channel.id) || "없음"}{videos && <><br />영상: {videos}</>}</>;
  else if (page) caption = <><b>{page.label}</b>부터 본 사람 <b>{count(page.visits)}명</b> → {pressed(page)}<br />들어온 길: {into(page.id) || "없음"}{page.id === "home" && view.unknown > 0 && <><br />첫 페이지 기록이 없는 직접 방문 {count(view.unknown)}명도 여기에 들어 있어요</>}</>;
  else if (selected === "contact") caption = <>{pressed(site)}<br />처음 본 곳: {into("contact") || "없음"}{site.intake > 0 && <><br />사진 접수를 끝까지 보낸 사람 {count(site.intake)}명</>}</>;
  else if (selected === "left") caption = <>상담 버튼을 안 누르고 나간 사람 <b>{count(left)}명</b><br />처음 본 곳: {into("left") || "없음"}</>;
  else caption = <><b>{count(site.visits)}명</b>이 들어와서 {pressed(site)}{site.was && <><br />{beforeLabel}에는 {count(site.was.visits)}명 → 상담 {count(site.was.contacts)}명{percent(site.was.contacts, site.was.visits) && ` (${percent(site.was.contacts, site.was.visits)})`}</>}</>;

  return (
    <div className={s.picture}>
      <ol className={s.steps} aria-label="그림 읽는 차례">
        <li>어디서</li><li>처음 본 페이지</li><li>상담 버튼</li>
      </ol>
      <svg viewBox={`-3 -8 366 ${HEIGHT + 10}`} className={s.svg} role="group"
        aria-label={`방문 ${count(site.visits)}명, 상담 버튼 ${count(site.contacts)}명, 그냥 나감 ${count(left)}명`}>
        <rect className={s.siteFrame} x={SITE.x} y={SITE.y} width={SITE.w} height={SITE.h} rx="18" />
        <rect className={s.contactFrame} data-dim={dim("contact")} x={CONTACT.x} y={CONTACT.y} width={CONTACT.w} height={CONTACT.h} rx="18" />
        {ribbons.map(r => <path key={r.key} d={r.d} className={s.ribbon} data-from={r.from} data-to={r.to} data-dim={!r.pinned || undefined} strokeWidth={r.width} />)}
        {ribbons.filter(r => r.to !== "left").map(r => <path key={`flow-${r.key}`} d={r.d} className={s.current} data-dim={!r.pinned || undefined} strokeWidth={Math.max(1.5, Math.min(4, r.width * 0.25))} />)}
        {ribbons.map(r => <polygon key={`arrow-${r.key}`} points={r.arrow} className={s.arrow} data-from={r.from} data-to={r.to} data-dim={!r.pinned || undefined} />)}

        {channels.map((node, i) => cell(node, channelBox(i), ICON[node.id as Channel]))}
        <g {...button("site", `리스토리 사이트 ${count(site.visits)}명`)} className={s.siteHead}>
          <rect x={SITE.x} y={SITE.y} width={SITE.w} height="33" fill="transparent" />
          <text x={SITE.x + 13} y={SITE.y + 23}>리스토리 사이트 <tspan className={s.siteCount}>{count(site.visits)}명</tspan></text>
        </g>
        {pages.map((node, i) => cell(node, pageBox(i)))}

        <g className={s.cell} data-kind="left" data-dim={dim("left")} {...button("left", `그냥 나감 ${count(left)}명`)}>
          <rect className={s.frame} x={LEFT.x} y={LEFT.y} width={LEFT.w} height={LEFT.h} rx="18" />
          <text className={s.name} x={LEFT.x + 12} y={LEFT.y + 26} style={{ fontSize: 14 }}>그냥 나감</text>
          <text className={s.number} x={LEFT.x + 12} y={LEFT.y + 62} style={{ fontSize: fit(`${count(left)}명`, LEFT.w - 22, 25, 14) }}>{count(left)}<tspan className={s.unit}>명</tspan></text>
          <text className={s.sub} x={LEFT.x + 12} y={LEFT.y + 86} style={{ fontSize: 12.5 }}>보고 나감</text>
        </g>
        <g className={s.contactHead} data-dim={dim("contact")} {...button("contact", `상담 버튼 누른 사람 ${count(site.contacts)}명`)}>
          <rect x={CONTACT.x} y={CONTACT.y} width={CONTACT.w} height={CONTACT.h} fill="transparent" />
          <text x={CONTACT.x + 13} y={CONTACT.y + 27}>상담 버튼 누름 <tspan className={s.contactCount}>{count(site.contacts)}명</tspan></text>
          {goals.map((goal, i) => {
            const box = goalBox(i);
            return (
              <g key={goal.key} className={s.goal} data-goal={goal.key}>
                <rect x={box.x} y={box.y} width={box.w} height={box.h} rx="11" />
                <text className={s.goalName} x={box.x + 9} y={box.y + 21}>{goal.label}</text>
                <text className={s.goalNumber} x={box.x + 9} y={box.y + 48} style={{ fontSize: fit(`${count(site[goal.key])}명`, box.w - 16, 22, 14) }}>{count(site[goal.key])}<tspan className={s.unit}>명</tspan></text>
              </g>
            );
          })}
        </g>

        {channels.map((node, i) => <Badge key={node.id} box={channelBox(i)} now={node.visits} was={was(node, "visits")} />)}
        <Badge box={{ ...SITE, w: SITE.w - 6 }} now={site.visits} was={was(site, "visits")} />
        <Badge box={LEFT} now={left} was={wasLeft} />
        <Badge box={{ ...CONTACT, w: CONTACT.w - 6 }} now={site.contacts} was={was(site, "contacts")} />
        {ribbons.map(r => r.tag && (
          <g key={`tag-${r.key}`} className={s.tag} data-to={r.to} aria-hidden="true">
            <rect x={r.tag.x} y={r.tag.y} width={r.tag.w} height={r.tag.h} rx="11" />
            <text x={r.tag.x + r.tag.w / 2} y={r.tag.y + 15.5} textAnchor="middle">{count(r.n)}명</text>
          </g>
        ))}
      </svg>
      <p className={s.caption} aria-live="polite">{caption}</p>
      <p className={s.tip}>{selected ? "같은 칸을 한 번 더 누르면 전체로 돌아가요." : "칸을 누르면 그 길만 보여요. 띠가 굵을수록 사람이 많아요."}</p>
    </div>
  );
}
