import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Circle, CircleCheck } from 'lucide-react';
import type { CalEvent } from '../../types';
import { addDays, eventsOn, sameDay, startOfDay, startOfWeek } from '../../calendarUtils';
import { EventCard, type CardKit } from './EventCard';
import { expandEvents } from '../../repeat';
import { t } from '../../i18n';
import { useStillLoading } from '../chat/net';
import { fmtDate, fmtTime, fmtWeekdayLong } from '../../i18n/format';

export interface DueTask {
  id: string;
  title: string;
  due: string; // YYYY-MM-DD
  done: boolean;
}

const WEEKS = 26; // half a year at first; more as you scroll (up to two years)
const MAX_WEEKS = 104;

/**
 * Schedule: the days with something on them, one after another (the phone's default view). Each day has its weekday
 * and date on the left (today in an accent circle), its events as full-width cards and the tasks due that day with
 * their checkbox. Today always shows, with a "now" line between what's over and what's next. Month names head each
 * month. It opens on the day picked (today at first) and keeps going as you scroll.
 */
export function ScheduleView({
  events,
  cursor,
  kit,
  dueTasks = [],
  onToggleTask,
  onOpenTask,
  onEmptyDay,
  onTopDay,
  peek,
}: {
  events: CalEvent[];
  cursor: Date;
  kit: CardKit;
  dueTasks?: DueTask[];
  onToggleTask?: (id: string) => void;
  onOpenTask?: (id: string) => void;
  onEmptyDay?: (d: Date) => void; // "Nothing planned": tap to add something
  onTopDay?: (d: Date) => void; // the day at the top as the list scrolls (the bar's month follows it)
  peek?: Date | null; // phones: the month browsed in the open date picker, so the list follows the bar's title
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const [from, setFrom] = useState(() => startOfWeek(cursor));
  const [weeks, setWeeks] = useState(WEEKS); // from the picked week on
  const [back, setBack] = useState(0); // earlier weeks loaded above it
  // Linked calendars' events show once the calendars themselves arrive (the second part of a cold start): until then
  // an empty day is unknown, not free.
  const fetching = useStillLoading();
  const span = weeks + back;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // A new date picked (the month title, Today): start from its week and scroll to it.
  const target = useRef<Date>(cursor);
  const goTo = (d: Date) => {
    target.current = d;
    const inRange = d >= from && d < addDays(from, span * 7);
    if (!inRange) {
      setFrom(startOfWeek(d));
      setWeeks(WEEKS);
      setBack(0);
    } else jump(d);
  };
  useEffect(() => goTo(cursor), [cursor.toDateString()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (peek) goTo(peek);
  }, [peek?.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => jump(target.current, true), [from]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Scrolls so `d` (or the first day after it with something on it) is at the top. */
  function jump(d: Date, instant = false) {
    const box = scroll.current;
    if (!box) return;
    const rows = [...box.querySelectorAll<HTMLElement>('[data-day]')];
    const key = startOfDay(d).getTime();
    let row: Element | undefined = rows.find((r) => Number(r.dataset.day) >= key);
    if (!row) return;
    // Phones: the week's range row above the day comes along.
    while (row.previousElementSibling?.classList.contains('sch-week')) row = row.previousElementSibling;
    // The month's name sticks to the top: the day goes just under it (or the name itself when the day starts a month).
    const opens = row.previousElementSibling?.classList.contains('sch-month');
    const head = box.querySelector<HTMLElement>('.sch-month');
    const sticky = opens || !head || getComputedStyle(head).position !== 'sticky' ? 0 : head.offsetHeight;
    const top = (opens ? (row.previousElementSibling as HTMLElement) : (row as HTMLElement)).offsetTop - sticky;
    box.scrollTo({ top: Math.max(0, top), behavior: instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // Repeating events: their dates in the weeks shown (more as it scrolls).
  const dated = useMemo(() => expandEvents(events, from.getTime(), addDays(from, span * 7).getTime()), [events, from, span]);
  const days = useMemo(() => {
    const out: { day: Date; list: CalEvent[]; tasks: DueTask[] }[] = [];
    const today = new Date(now);
    for (let i = 0; i < span * 7; i++) {
      const day = addDays(from, i);
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      const list = eventsOn(dated, day).sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.start.localeCompare(b.start));
      const tasks = dueTasks.filter((t) => t.due === key);
      if (list.length || tasks.length || sameDay(day, today) || sameDay(day, cursor)) out.push({ day, list, tasks });
    }
    return out;
  }, [dated, from, span, dueTasks, now, cursor]);

  // Near the bottom: four more weeks.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => es.some((x) => x.isIntersecting) && setWeeks((w) => Math.min(w + 13, MAX_WEEKS)), { root: scroll.current, rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // Quiet weeks add no rows, so the end stays in view: keep going until something shows up (or two years).
  useEffect(() => {
    const el = end.current;
    const box = scroll.current;
    if (!el || !box || weeks >= MAX_WEEKS) return;
    if (el.getBoundingClientRect().top < box.getBoundingClientRect().bottom + 400) setWeeks((w) => Math.min(w + 13, MAX_WEEKS));
  }, [weeks]);

  // Scrolling near the top loads earlier weeks (Google's), without the list jumping under the finger; up to two years back.
  const loading = useRef(false);
  const earlier = () => {
    const box = scroll.current;
    if (loading.current || !box || from.getTime() <= addDays(new Date(now), -MAX_WEEKS * 7).getTime()) return;
    loading.current = true;
    const before = box.scrollHeight - box.scrollTop;
    setFrom((f) => addDays(f, -28));
    setBack((b) => b + 4);
    requestAnimationFrame(() => {
      box.scrollTop = box.scrollHeight - before;
      loading.current = false;
    });
  };

  const today = new Date(now);
  let month = -1;
  let week = -1;
  let prev: Date | null = null;
  const monthName = (d: Date) => fmtDate(d, { month: 'long', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
  /** Whole months with nothing on them still get their name and one quiet line, so the list never seems to skip one. */
  const quietMonths = (day: Date) => {
    const out: Date[] = [];
    if (prev) for (let m = new Date(prev.getFullYear(), prev.getMonth() + 1, 1); m < new Date(day.getFullYear(), day.getMonth(), 1); m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) out.push(m);
    prev = day;
    return out.map((m) => (
      <Fragment key={`q${m.getTime()}`}>
        <div className="sch-month">{monthName(m)}</div>
        <div className="sch-gap">{fetching ? t('Loading…') : t('Nothing planned this month')}</div>
      </Fragment>
    ));
  };
  /** Phones (Google's schedule): a quiet "12 to 18 Oct" row at the start of each week that has something on it. */
  const weekRows = (day: Date) => {
    if (!kit.phone) return null;
    const w = startOfWeek(day).getTime();
    if (w <= week) return null;
    const out: Date[] = [];
    // Quiet weeks between are skipped (Google lists each as a row; months of them read as noise).
    out.push(new Date(w));
    week = w;
    return out.map((s) => {
      const e = addDays(s, 6);
      const first = s.getMonth() === e.getMonth() ? String(s.getDate()) : fmtDate(s, { day: 'numeric', month: 'short' });
      return (
        <div key={`w${s.getTime()}`} className="sch-week">
          {t('{first} to {last}', { first, last: fmtDate(e, { day: 'numeric', month: 'short' }) })}
        </div>
      );
    });
  };
  return (
    <div
      className="sch"
      ref={scroll}
      onScroll={(e) => {
        const box = e.currentTarget;
        if (box.scrollTop < 240) earlier();
        if (!onTopDay || frame.current) return;
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          const row = [...box.querySelectorAll<HTMLElement>('[data-day]')].find((r) => r.offsetTop + r.offsetHeight > box.scrollTop + 8);
          if (row) onTopDay(new Date(Number(row.dataset.day)));
        });
      }}
    >
      {days.map(({ day, list, tasks }) => {
        const isToday = sameDay(day, today);
        // Phones: the bar already says the month on screen, so the list names only the other months.
        const barMonth = kit.phone && day.getMonth() === cursor.getMonth() && day.getFullYear() === cursor.getFullYear();
        const quiet = quietMonths(day);
        const mh = day.getMonth() !== month && !barMonth ? monthName(day) : null;
        month = day.getMonth();
        // Today: the "now" line goes before the first thing that hasn't ended.
        const nowAt = isToday ? list.findIndex((e) => !e.allDay && new Date(e.end).getTime() > now) : -2;
        return (
          <Fragment key={day.toDateString()}>
            {quiet}
            {mh && <div className="sch-month">{mh}</div>}
            {weekRows(day)}
            <section className={`sch-day${isToday ? ' today' : ''}`} data-day={startOfDay(day).getTime()} aria-label={fmtWeekdayLong(day)}>
              <div className="sch-date" aria-hidden>
                <span className="sch-dow">{fmtDate(day, { weekday: 'short' })}</span>
                <span className="sch-num">{day.getDate()}</span>
              </div>
              <div className="sch-items">
                {tasks.map((task) => (
                  <div key={task.id} className={`sch-task${task.done ? ' done' : ''}`}>
                    <button type="button" className={`ev-check${task.done ? ' on' : ''}`} aria-label={task.done ? t('{title}: done', { title: task.title }) : t('Mark “{title}” done', { title: task.title })} aria-pressed={task.done} onClick={() => onToggleTask?.(task.id)}>
                      {kit.phone ? task.done ? <CircleCheck size={18} /> : <Circle size={18} /> : task.done && <Check size={13} strokeWidth={3} />}
                    </button>
                    <button type="button" className="sch-task-title" onClick={() => onOpenTask?.(task.id)}>
                      {task.title}
                    </button>
                  </div>
                ))}
                {list.map((e, i) => (
                  <Fragment key={e.id}>
                    {i === nowAt && <NowLine />}
                    <EventCard e={e} kit={kit} now={now} />
                  </Fragment>
                ))}
                {isToday && nowAt === -1 && list.length > 0 && <NowLine />}
                {!list.length && !tasks.length &&
                  (fetching ? (
                    <div className="sch-free sch-loading" role="status">
                      {t('Loading…')}
                    </div>
                  ) : (
                    <button type="button" className="sch-free" onClick={() => onEmptyDay?.(day)}>
                      {isToday ? t('Nothing planned today') : t('Nothing planned')}
                    </button>
                  ))}
              </div>
            </section>
          </Fragment>
        );
      })}
      {/* The end line only once everything ahead has been looked at; until then the same room, empty. */}
      <div ref={end} className="sch-end">
        {weeks >= MAX_WEEKS && !fetching && t('Nothing planned after this')}
      </div>
    </div>
  );
}

function NowLine() {
  return (
    <div className="sch-now" role="separator" aria-label={t('Now, {time}', { time: fmtTime(new Date()) })}>
      <span />
    </div>
  );
}
