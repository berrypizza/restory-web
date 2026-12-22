"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Job } from "./lib/types";
import type { Tech } from "./lib/constants";
import { formatFullDate, thisYearMonth, today } from "./lib/utils";
import { canScheduleInstall, inQueue, visitsForJob, workQueues, workStatus, type QueueField, type VisitPhase, type WorkStatus } from "./lib/schedule";
import type { FollowUpDraft, FollowUpKind } from "./lib/followUp";
import { getJobTechs, getVisibleMemo, jobHasTech } from "./lib/jobTechs";
import { useJobs, emptyForm, formFromJob } from "./hooks/useJobs";
import AdminNavigation, { destinations } from "./components/AdminNavigation";
import AdminIcon from "./components/AdminIcon";
import JobForm from "./components/JobForm";
import FollowUpDialog from "./components/FollowUpDialog";
import JobRemovalDialog, { type RemovalRequest } from "./components/JobRemovalDialog";
import HomeTab from "./tabs/HomeTab";
import IntakeHomeCard from "./components/IntakeHomeCard";
import CalendarTab, { type CalendarView } from "./tabs/CalendarTab";
import loadComponent from "next/dynamic";
import type { ReportView } from "./tabs/StatsTab";
import ListTab from "./tabs/ListTab";
import s from "./workspace.module.css";

const IntakeDesk = loadComponent(() => import("./intake/IntakeDesk"));
const FunnelDesk = loadComponent(() => import("./funnel/FunnelDesk"), {
  loading: () => <p role="status" className={s.loading}>유입 흐름을 여는 중…</p>,
});
const StatsTab = loadComponent(() => import("./tabs/StatsTab"), {
  loading: () => <p role="status" className={s.loading}>집계를 불러오는 중…</p>,
});

function subscribeTab(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}
const readTab = () => window.location.hash.slice(1);
const defaultTab = () => "home";
function readCalendarTarget() {
  if (typeof window === "undefined" || window.location.hash !== "#calendar") return null;
  const query = new URLSearchParams(window.location.search);
  const date = query.get("day"), id = query.get("job");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !id || !/^[\da-f-]{36}$/i.test(id)) return null;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? { date, id } : null;
}
function subscribeDay(notify: () => void) {
  const timer = window.setInterval(notify, 60_000);
  document.addEventListener("visibilitychange", notify);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", notify);
  };
}
const normalize = (value: unknown) =>
  String(value ?? "")
    .replace(/[\s-]/g, "")
    .toLowerCase();

export default function AdminWorkspace({ user, isAdmin, onLogout }: { user: Tech; isAdmin: boolean; onLogout: () => void }) {
  const requestedTab = useSyncExternalStore(subscribeTab, readTab, defaultTab);
  const currentDay = useSyncExternalStore(subscribeDay, today, today);
  const reportViews: ReportView[] = isAdmin ? ["stats", "expenses", "analysis", "reviews"] : ["stats", "reviews"];
  const reportView = reportViews.find(view => view === requestedTab);
  const queue = requestedTab === "unscheduled" || (isAdmin && requestedTab === "unassigned")
    ? requestedTab : undefined;
  const destinationId = reportView ? "stats" : queue ? "jobs" : requestedTab;
  const destination = destinations.find(item => item.id === destinationId) ?? destinations[0];
  const tab = isAdmin && (requestedTab === "intake" || requestedTab === "funnel") ? requestedTab : destination.id;
  // 접수함과 유입 흐름은 작업 일정을 기다리지 않고 따로 불러온다
  const ownData = tab === "intake" || tab === "funnel";
  const title = tab === "intake" ? "고객 접수함" : tab === "funnel" ? "유입 흐름" : tab === "stats" && !isAdmin ? "내 실적" : destination.label;
  const roleFilter = isAdmin ? "전체" : user;
  const [techFilter, setTechFilter] = useState<Tech | "전체">(roleFilter);
  const [calTechFilter, setCalTechFilter] = useState<Tech | "전체">(roleFilter);
  const [statusFilter, setStatusFilter] = useState<WorkStatus>("전체");
  const [listMonth, setListMonth] = useState(thisYearMonth);
  const [reportMonth, setReportMonth] = useState(thisYearMonth);
  const [target] = useState(readCalendarTarget);
  const [selectedDay, setSelectedDay] = useState(() => target?.date ?? today());
  const calendarViewKey = `restory-calendar-view:${user}`;
  const [calendarView, setCalendarView] = useState<CalendarView>(() => {
    try { return sessionStorage.getItem(calendarViewKey) === "week" ? "week" : "month"; }
    catch { return "month"; }
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [original, setOriginal] = useState<Job | null>(null);
  const newJobId = useRef<string | null>(null);
  const [followUp, setFollowUp] = useState<{ job: Job; kind: FollowUpKind } | null>(null);
  const [removal, setRemoval] = useState<RemovalRequest | null>(null);
  const [editPhase, setEditPhase] = useState<VisitPhase>("visit");
  const [initialField, setInitialField] = useState<QueueField>();
  const [saveError, setSaveError] = useState("");
  const [form, setForm] = useState(() => emptyForm());
  const [focusJob, setFocusJob] = useState<{ id: string; phase: VisitPhase } | null>(
    () => target ? { id: target.id, phase: "visit" } : null,
  );
  const searchInput = useRef<HTMLInputElement>(null);
  const searchRequested = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const pageKey = queue ?? tab;
  const previousTab = useRef<string>(pageKey);
  const { jobs, hasData, loadError, refreshing, load, update, deleteJob, save, setInstallSchedule, createAftercare, reviewPending } = useJobs();
  const visibleJobs = useMemo(() => isAdmin ? jobs : jobs.filter(j => jobHasTech(j, user)), [isAdmin, jobs, user]);

  useEffect(() => {
    if (tab === "jobs" && hasData && searchRequested.current) {
      searchRequested.current = false;
      window.scrollTo({ top: 0, behavior: "instant" });
      searchInput.current?.focus({preventScroll: true});
    } else if (previousTab.current !== pageKey) {
      window.scrollTo({ top: 0, behavior: "instant" });
      heading.current?.focus({ preventScroll: true });
    }
    if (tab !== "jobs") searchRequested.current = false;
    previousTab.current = pageKey;
  }, [hasData, pageKey, tab]);

  useEffect(() => {
    if (tab !== "calendar" || !focusJob) return;
    const target = document.getElementById(`schedule-${focusJob.id}-${focusJob.phase}`);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      target.focus({preventScroll:true});
      target.scrollIntoView({block: "nearest",behavior: "instant"});
      setFocusJob(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusJob, jobs, tab]);

  useEffect(() => {
    if (!saveNotice) return;
    const timer = window.setTimeout(() => setSaveNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [saveNotice]);

  function startEdit(job: Job, phase: VisitPhase = "visit", field?: QueueField) {
    if (field === "install_date") {
      openFollowUp(job, "install");
      return;
    }
    setEditPhase(phase);
    setInitialField(field);
    setSaveError("");
    setSaveNotice("");
    setForm(formFromJob(job));
    setOriginal(job);
    setShowForm(true);
  }
  function openNew() {
    newJobId.current = crypto.randomUUID();
    setSaveNotice("");
    setInitialField(undefined);
    setSaveError("");
    setForm(emptyForm(tab === "calendar" ? selectedDay : today()));
    setOriginal(null);
    setShowForm(true);
  }
  function changeCalendarView(view: CalendarView) {
    setCalendarView(view);
    try { sessionStorage.setItem(calendarViewKey, view); } catch { /* Keep the selection in memory. */ }
  }
  function showDay(date: string) {
    setCalTechFilter(roleFilter);
    setSelectedDay(date);
    setFocusJob(null);
    if (tab !== "calendar") window.location.assign("#calendar");
  }
  function showInCalendar(jobId: string, date: string, phase: VisitPhase = "visit") {
    showDay(date);
    setFocusJob({ id: jobId, phase });
  }
  function showScheduledIntake(jobId: string, date: string) {
    void load();
    showInCalendar(jobId, date);
    const url = new URL(window.location.href);
    url.searchParams.set("day", date);
    url.searchParams.set("job", jobId);
    url.hash = "calendar";
    window.history.replaceState(window.history.state, "", url);
  }
  function openFollowUp(job: Job, kind: FollowUpKind) {
    if (!isAdmin) return;
    setSaveNotice("");
    setFollowUp({ job, kind });
  }
  async function saveFollowUp(draft: FollowUpDraft, onError: (message: string) => void) {
    if (!isAdmin || !followUp) return;
    const { job, kind } = followUp;
    const current = jobs.find(row => row.id === job.id);
    if (!current || current.status === "취소") {
      onError("이 작업의 상태가 바뀌었어요. 창을 닫고 작업을 다시 확인해 주세요.");
      return;
    }
    if (kind === "aftercare") {
      const created = await createAftercare(job, draft);
      showInCalendar(created.id, created.visit_date);
      setSaveNotice("A/S 방문을 등록했어요. 매출에서 제외돼요.");
    } else {
      if (!canScheduleInstall(current) || draft.date < current.visit_date) {
        onError("실측 일정이나 완료 상태가 바뀌었어요. 작업을 다시 확인해 주세요.");
        return;
      }
      if (!(await setInstallSchedule(job, draft.date, draft.time, onError))) return;
      showInCalendar(job.id, draft.date, "install");
      setSaveNotice("시공 일정을 저장했어요.");
    }
    setFollowUp(null);
  }
  async function confirmRemoval(onError: (message: string) => void) {
    if (!isAdmin || !removal) return;
    const { job, scope } = removal;
    if (scope === "install") {
      if (!(await setInstallSchedule(job, null, null, onError))) return;
      showInCalendar(job.id, job.visit_date);
      setSaveNotice("시공 일정을 삭제했어요.");
    } else {
      await deleteJob(job.id);
      setSaveNotice("접수 전체를 삭제했어요.");
      window.requestAnimationFrame(() => document.getElementById("day-agenda")?.focus());
    }
    setRemoval(null);
  }
  function showSource(id: string) {
    const source = visibleJobs.find(job => job.id === id);
    const visit = source && visitsForJob(source).at(-1);
    if (visit) showInCalendar(id, visit.date, visit.phase);
    else setSaveNotice("원작업 일정을 찾을 수 없어요.");
  }
  const closeForm = () => {
    setShowForm(false);
    setOriginal(null);
  };
  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await save(form, original, newJobId.current, (id, visitDate) => {
        closeForm();
        const changedInstall = original && (original.install_date !== form.install_date || (original.install_time || null) !== form.install_time);
        const showInstall = original && (editPhase === "install" || changedInstall) && form.install_date && (form.is_measurement || form.visit_date !== form.install_date) ? form.install_date : null;
        showInCalendar(id, showInstall || visitDate, showInstall ? "install" : "visit");
        setSaveNotice(original ? "일정을 수정했어요." : "일정을 등록했어요.");
      }, setSaveError);
    } finally {
      setSaving(false);
    }
  }
  const query = normalize(searchQuery);
  const matchSearch = (job: Job) =>
    !query ||
    [
      job.name,
      job.phone,
      job.region,
      job.symptom,
      job.customer_notes,
      getVisibleMemo(job.memo),
      ...getJobTechs(job),
      job.visit_date,
      job.install_date,
      job.install_completed_on,
      job.is_aftercare ? "A/S AS 에이에스" : "",
    ].some((value) => normalize(value).includes(query));

  const visibleReviews = isAdmin ? reviewPending : reviewPending.filter((j) => jobHasTech(j, user));
  const filtered = tab === "jobs" ? visibleJobs.filter(j => {
    if (queue) return inQueue(j, queue) && matchSearch(j);
    return (query || j.visit_date?.startsWith(listMonth) || j.install_date?.startsWith(listMonth) || j.install_completed_on?.startsWith(listMonth)) &&
      (statusFilter === "전체" || workStatus(j) === statusFilter) && jobHasTech(j, techFilter) && matchSearch(j);
  }) : [];
  function resetList() {
    setStatusFilter("전체");
    setTechFilter(roleFilter);
    setSearchQuery("");
  }
  function searchJobs() {
    resetList();
    if (tab === "calendar") setTechFilter(calTechFilter);
    searchRequested.current = true;
    window.location.hash = "jobs";
  }

  return (
    <div className={s.workspace}>
      <a
        className={s.skip}
        href="#admin-main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("admin-main")?.focus();
        }}
      >
        본문으로 이동
      </a>
      <AdminNavigation active={tab} name={user} isAdmin={isAdmin} onLogout={onLogout} onRefresh={() => void load()} refreshing={refreshing} />
      <main id="admin-main" tabIndex={-1} className={s.main}>
        <div className={s.inner}>
          <header className={s.pageHead}>
            <div>
              <h1 ref={heading} tabIndex={-1}>
                {title}
              </h1>
              {tab === "home" && <p className={s.date}>{formatFullDate(currentDay)} · {isAdmin ? "전체 기사" : user + " 기사"}</p>}
            </div>
            <div className={s.tools}>
              {(tab === "calendar" || tab === "home") && (
                <button type="button" className={s.searchLink} aria-label="작업 검색" title="작업 검색" onClick={searchJobs}>
                  <AdminIcon name="search" size={18} /><span>작업 검색</span>
                </button>
              )}
              {tab !== "stats" && !ownData && isAdmin && <button type="button" className={s.primary} onClick={openNew}><AdminIcon name="plus" size={18} />일정 등록</button>}
            </div>
          </header>

          {tab === "home" && isAdmin && <IntakeHomeCard />}
          {tab === "intake" && <IntakeDesk onView={showScheduledIntake} />}
          {tab === "funnel" && <FunnelDesk jobs={hasData ? jobs : null} />}
          {!ownData && loadError && (
            <div className={s.error} role="alert">
              <div>
                <strong>일정을 불러오지 못했어요</strong>
                <p>
                  {hasData
                    ? "마지막으로 불러온 일정을 표시하고 있어요."
                    : "연결 상태를 확인하고 다시 시도해 주세요."}
                </p>
              </div>
              <button type="button" onClick={() => void load()} disabled={refreshing}>
                다시 시도
              </button>
            </div>
          )}
          {!ownData && !hasData && !loadError && (
            <p role="status" className={s.loading}>
              일정을 불러오는 중…
            </p>
          )}
          {hasData && (
            <>
              {tab === "home" && (
                <HomeTab jobs={visibleJobs} day={currentDay} isAdmin={isAdmin} reviews={visibleReviews.length}
                  onVisit={showInCalendar} onDay={showDay} onQueue={resetList} />
              )}
              {tab === "jobs" && (
                <div className={s.search} role="search">
                  <AdminIcon name="search" size={20} />
                  <input
                    ref={searchInput}
                    type="search"
                    aria-label={queue ? workQueues[queue].label + " 작업 검색" : "전체 기간 작업 검색"}
                    placeholder={queue ? "이 목록에서 고객명, 연락처, 주소 검색" : "전체 기간에서 고객명, 연락처, 주소, 품목 검색"}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button
                      className={s.square}
                      type="button"
                      aria-label="검색어 지우기"
                      onClick={() => {
                        setSearchQuery("");
                        searchInput.current?.focus();
                      }}
                    >
                      <AdminIcon name="close" size={16} />
                    </button>
                  )}
                </div>
              )}

              {tab === "calendar" && (
                <CalendarTab
                  jobs={visibleJobs}
                  view={calendarView}
                  onView={changeCalendarView}
                  selectedDay={selectedDay}
                  onSelectDay={setSelectedDay}
                  calTechFilter={calTechFilter}
                  setCalTechFilter={setCalTechFilter}
                  isAdmin={isAdmin}
                  loggedUser={user}
                  onUpdate={update}
                  onEdit={startEdit}
                  onFollowUp={openFollowUp}
                  onShowSource={showSource}
                  onRemoveInstall={job => setRemoval({ job, scope: "install" })}
                  onDeleteJob={job => setRemoval({ job, scope: "job" })}
                />
              )}
              {tab === "jobs" && (
                <ListTab
                  key={JSON.stringify([queue, query, listMonth, statusFilter, techFilter])}
                  filtered={filtered}
                  monthFilter={listMonth}
                  setMonthFilter={setListMonth}
                  statusFilter={statusFilter}
                  setStatusFilter={setStatusFilter}
                  techFilter={techFilter}
                  setTechFilter={setTechFilter}
                  isAdmin={isAdmin}
                  loggedUser={user}
                  onEdit={startEdit}
                  onFollowUp={openFollowUp}
                  queue={queue}
                  onReset={resetList}
                  onShowSchedule={showInCalendar}
                  hasSearchQuery={Boolean(query)}
                />
              )}
              {tab === "stats" && (
                <StatsTab monthFilter={reportMonth} setMonthFilter={setReportMonth} jobs={visibleJobs} isAdmin={isAdmin} loggedUser={user} reviewPending={visibleReviews} onUpdate={update} view={reportView ?? "stats"} />
              )}
            </>
          )}
        </div>
      </main>
      <div role="status" className={s.saveNotice}>
        {saveNotice}
      </div>
      {showForm && (
        <JobForm
          form={form}
          customerNotes={original?.customer_notes}
          setForm={setForm}
          editId={original?.id ?? null}
          initialField={initialField}
          saveError={saveError}
          saving={saving}
          onSave={handleSave}
          onClose={closeForm}
        />
      )}
      {followUp && <FollowUpDialog job={followUp.job} kind={followUp.kind} onClose={() => setFollowUp(null)} onSave={saveFollowUp} />}
      {removal && <JobRemovalDialog request={removal} onClose={() => setRemoval(null)} onConfirm={confirmRemoval} />}
    </div>
  );
}
