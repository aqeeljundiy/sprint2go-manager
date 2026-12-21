import { TopBar } from '../../mobile/TopBar';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, FolderInput, ListTodo, Lock, MoreHorizontal, Pin, PinOff, Plus, RotateCcw, Search, SquarePen, Trash2, Users, X } from 'lucide-react';
import type { Note } from '../../types';
import { term } from '../../terms';
import { relative } from '../../utils';
import { htmlToText } from '../../sanitize';
import { useCreateAction, useTitleMenu } from '../../mobile/chrome';
import { fmtDate, fmtMonth, fmtTime } from '../../i18n/format';
import { Avatar } from '../Avatar';
import { EmptyState } from '../ui/EmptyState';
import { PushScreen } from '../ui/PushScreen';
import { Select, Dot } from '../ui/Select';
import { SwipeRow } from '../ui/SwipeRow';
import { useActionMenu, type SheetAction } from '../ui/ActionSheet';
import { useLeaving } from '../ui/Smooth';
import { firstLine, hasTasks, snippetAround } from './noteHtml';
import { noteActions, type NoteMenuCtx } from './noteMenu';
import { useNoteMenu, type NotesApi } from './useNoteMenu';
import { KEEP_DAYS } from './noteDraft';
import { t, tn } from '../../i18n';
import { teamV2 } from '../../surface';

export type NotesFilter = 'all' | 'pinned' | 'private' | 'team' | 'shared' | `client:${string}`;
type Facet = { kind: 'pinned' | 'shared' | 'tasks' } | { kind: 'project'; id: string } | { kind: 'person'; id: string };

const inFilter = (n: Note, f: NotesFilter, me: string) =>
  f === 'all' ? true : f === 'pinned' ? !!n.pinned : f === 'private' ? n.visibility === 'private' : f === 'team' ? n.visibility === 'team' : f === 'shared' ? n.visibility === 'team' && n.ownerId !== me : n.clientId === f.slice(7);
function inFacet(n: Note, f: Facet | null, me: string) {
  if (!f) return true;
  switch (f.kind) {
    case 'pinned':
      return !!n.pinned;
    case 'shared':
      return n.visibility === 'team' && n.ownerId !== me;
    case 'tasks':
      return hasTasks(n);
    case 'project':
      return n.clientId === f.id;
    case 'person':
      return n.ownerId === f.id;
  }
}
const matches = (n: Note, q: string) => !q || `${n.title} ${htmlToText(n.html)}`.toLowerCase().includes(q.toLowerCase());
/** Apple Notes' sections: Today, Yesterday, Previous 7 days, Previous 30 days, then each month. */
function sectionOf(iso: string, now = new Date()) {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return { key: 'today', label: t('Today') };
  if (diff === 1) return { key: 'yesterday', label: t('Yesterday') };
  if (diff < 7) return { key: 'week', label: t('Previous 7 days') };
  if (diff < 30) return { key: 'month', label: t('Previous 30 days') };
  return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.getFullYear() === now.getFullYear() ? fmtDate(d, { month: 'long' }) : fmtMonth(d) };
}
/** When, the short way Apple Notes puts it before the first line: 13:05, Yesterday, Mon, 8 Oct. */
function whenShort(iso: string, now = new Date()) {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return fmtTime(d);
  if (diff === 1) return t('Yesterday');
  if (diff < 7) return fmtDate(d, { weekday: 'short' });
  return fmtDate(d, d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

const byPinnedThenNew = (a: Note, b: Note) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt.localeCompare(a.updatedAt);

/**
 * The notes: the first screen on a phone (an open note pushes over it), the side panel on desktop. Pinned first,
 * then the latest. On a phone: chips on top for Only me, Shared with me and each project; the search at the bottom,
 * with chips before you type; swipe a row right to pin it, left to move it or delete it; hold it for its menu.
 */
export function NotesList({
  notes,
  api,
  current,
  filter,
  onFilter,
  onOpen,
  onNew,
  phone,
  part,
}: {
  notes: Note[]; // the company's notes this person sees, Recently deleted included
  api: NotesApi;
  current: string | null;
  filter: NotesFilter;
  onFilter: (f: NotesFilter) => void;
  onOpen: (id: string, find?: string) => void;
  onNew: () => void;
  phone: boolean;
  /** v2 on a computer shows Notes in three columns: 'places' fills the sidebar, 'list' is the column next to the note. Unset: v1's one sidebar. */
  part?: 'places' | 'list';
}) {
  useCreateAction('notes', { label: t('New note'), icon: SquarePen, run: onNew });
  const me = api.me;
  const { ctx, sheets } = useNoteMenu(api);
  const [q, setQ] = useState('');
  const [facet, setFacet] = useState<Facet | null>(null);
  const [searching, setSearching] = useState(false);
  const [deskFocus, setDeskFocus] = useState(false);
  const [trash, setTrash] = useState(false);
  // On v2 the places and the list are two columns (two of these): Recently deleted opens and closes in both at once.
  const showTrash = (on: boolean) => dispatchEvent(new CustomEvent('s2g:notes-trash', { detail: on }));
  useEffect(() => {
    const on = (e: Event) => setTrash(!!(e as CustomEvent<boolean>).detail);
    addEventListener('s2g:notes-trash', on);
    return () => removeEventListener('s2g:notes-trash', on);
  }, []);
  const live = useMemo(() => notes.filter((n) => !n.deletedAt), [notes]);
  const deleted = useMemo(() => notes.filter((n) => n.deletedAt && (n.ownerId === me || n.deletedBy === me)).sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '')), [notes, me]);
  const query = q.trim();
  const shown = useMemo(() => live.filter((n) => inFilter(n, query || facet ? 'all' : filter, me) && inFacet(n, facet, me) && matches(n, query)).sort(byPinnedThenNew), [live, filter, facet, query, me]);
  const withNotes = api.clients.filter((c) => live.some((n) => n.clientId === c.id));
  const rows = useLeaving(shown, (n) => n.id);
  const pinned = rows.filter((r) => r.item.pinned);
  const rest = rows.filter((r) => !r.item.pinned);
  const looking = !!(query || facet);
  const byDate = (list: typeof rows) => {
    const out: { key: string; label: string; rows: typeof rows }[] = [];
    for (const r of list) {
      const s = sectionOf(r.item.updatedAt);
      const last = out[out.length - 1];
      if (last && last.key === s.key) last.rows.push(r);
      else out.push({ ...s, rows: [r] });
    }
    return out;
  };

  // Phones: Apple's folder list is the title switcher (All notes, Only me, Shared with me, each project, Recently deleted).
  useTitleMenu(
    'notes',
    phone && {
      label: t('Which notes'),
      value: filter,
      options: [
        { value: 'all', label: t('All notes'), icon: <SquarePen size={15} /> },
        // v2: Pinned is also a tab in Notes' bar (board 07.12), so the title can name it.
        ...(teamV2 ? [{ value: 'pinned', label: t('Pinned'), icon: <Pin size={15} /> }] : []),
        { value: 'private', label: t('Only me'), icon: <Lock size={15} /> },
        { value: 'shared', label: t('Shared with me'), icon: <Users size={15} /> },
        ...withNotes.map((c) => ({ value: `client:${c.id}`, label: c.name, group: `${term.Many}`, icon: <Dot color={c.color} /> })),
        ...(deleted.length ? [{ value: 'trash', label: t('Recently deleted'), group: t('More'), icon: <Trash2 size={15} /> }] : []),
      ],
      onChange: (v) => (v === 'trash' ? showTrash(true) : onFilter(v as NotesFilter)),
    },
  );
  const mixed = filter === 'all' || filter === 'shared';
  const row = (r: { item: Note; leaving: boolean }) => <NoteRow key={r.item.id} n={r.item} leaving={r.leaving} ctx={ctx} api={api} active={!phone && current === r.item.id} q={query} phone={phone} mixed={mixed} pinHead={!looking} onOpen={(find) => (setSearching(false), onOpen(r.item.id, find))} />;
  const list = (
    <>
      {pinned.length > 0 && !looking && <div className="nl-head">{t('Pinned')}</div>}
      {(looking ? rows : pinned).map(row)}
      {/* The rest under date headings, as on the phone and in Apple Notes (Today, Previous 7 days, months). */}
      {!looking &&
        byDate(rest).map((s) => (
          <Fragment key={s.key}>
            <div className="nl-head">{s.label}</div>
            {s.rows.map(row)}
          </Fragment>
        ))}
      {!shown.length &&
        (looking ? (
          <p className="nl-none">{query ? t('No notes with “{query}”.', { query }) : t('No notes here.')}</p>
        ) : (
          filter === 'all' ? (
            <EmptyState compact icon={<SquarePen size={20} />} title={t('No notes yet')} text={phone ? t('Tap the pen to write one.') : t('Give it a title, then write.')} />
          ) : (
            // A filter hides them: say so, and offer the way back (not "write one", the button is right above).
            <EmptyState compact title={t('No notes in this view')} action={<button type="button" className="link-btn" onClick={() => onFilter('all')}>{t('Show all notes')}</button>} />
          )
        ))}
      {/* Recently deleted is in the Show menu too; the link at the bottom only while it's in easy reach. */}
      {deleted.length > 0 && !looking && shown.length <= 8 && (
        <button type="button" className="nl-trash" onClick={() => showTrash(true)}>
          <Trash2 size={17} />
          <span>{t('Recently deleted')}</span>
          <ChevronRight size={16} />
        </button>
      )}
    </>
  );

  const trashView = <RecentlyDeleted notes={deleted} api={api} onOpen={(id) => onOpen(id)} />;

  // The people whose notes this person sees most, latest first on a tie.
  const ranked = new Map<string, { n: number; at: string }>();
  for (const n of live) if (n.ownerId !== me) {
    const r = ranked.get(n.ownerId) ?? { n: 0, at: '' };
    ranked.set(n.ownerId, { n: r.n + 1, at: n.updatedAt > r.at ? n.updatedAt : r.at });
  }
  const people = [...ranked].sort((a, b) => b[1].n - a[1].n || b[1].at.localeCompare(a[1].at)).map(([id]) => api.users.find((u) => u.id === id)).filter(Boolean).slice(0, 4);
  const facets: { f: Facet; label: string; icon: React.ReactNode }[] = [
    { f: { kind: 'pinned' }, label: t('Pinned'), icon: <Pin size={14} /> },
    { f: { kind: 'shared' }, label: t('Shared with me'), icon: <Users size={14} /> },
    { f: { kind: 'tasks' }, label: t('Has tasks'), icon: <ListTodo size={14} /> },
    ...withNotes.map((c) => ({ f: { kind: 'project', id: c.id } as Facet, label: c.name, icon: <Dot color={c.color} /> })),
    ...people.map((u) => ({ f: { kind: 'person', id: u!.id } as Facet, label: u!.name.split(' ')[0], icon: <Avatar person={u!} size={18} /> })),
  ];
  const same = (a: Facet | null, b: Facet) => !!a && a.kind === b.kind && ('id' in a ? a.id : '') === ('id' in b ? b.id : '');

  // The Search tab in Notes' own bar (App's useAppSections) puts the cursor in this search.
  const phoneRoot = useRef<HTMLElement>(null);
  useEffect(() => {
    const on = () => phoneRoot.current?.querySelector<HTMLInputElement>('.nl-search input')?.focus();
    addEventListener('s2g:notes-search', on);
    return () => removeEventListener('s2g:notes-search', on);
  }, []);
  const compose = (
    <button className="compose-btn" onClick={onNew} title={t('New note')}>
      <Plus size={16} />
      <span className="sb-label">{t('New note')}</span>
    </button>
  );
  const searchBox = (
    <>
      <label className="notes-search sb-label">
        <Search size={14} />
        <input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setDeskFocus(true)} onBlur={() => setDeskFocus(false)} placeholder={facet ? t('Search in {place}', { place: facets.find((x) => same(facet, x.f))?.label ?? '' }) : t('Search notes')} aria-label={t('Search notes')} />
        {(q || facet) && (
          <button type="button" className="icon-btn sm" onClick={() => (setQ(''), setFacet(null))} aria-label={t('Clear the search')}>
            <X size={14} />
          </button>
        )}
      </label>
      {/* The same ways to narrow a search as on the phone, while the field has focus and nothing is typed. */}
      <div className={`fold sb-label${(deskFocus && !query) || facet ? ' open' : ''}`}>
        <div>
          <div className="nl-facets notes-facets" aria-label={t('Narrow the search')}>
            {facets.map((x) => (
              <button key={x.label + x.f.kind} type="button" className={`nl-chip${same(facet, x.f) ? ' on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setFacet(same(facet, x.f) ? null : x.f)}>
                {x.icon}
                {x.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
  const places: [NotesFilter, string, React.ReactNode][] = [
    ['all', t('All notes'), <SquarePen key="i" size={17} />],
    ['private', t('Only me'), <Lock key="i" size={17} />],
    ['shared', t('Shared with me'), <Users key="i" size={17} />],
    ...withNotes.map((c) => [`client:${c.id}` as NotesFilter, c.name, <Dot key="i" color={c.color} />] as [NotesFilter, string, React.ReactNode]),
  ];

  // v2, the first column (board 06.70): one row for every place, each project with notes, then Recently deleted.
  if (!phone && part === 'places')
    return (
      <>
        {compose}
        <nav className="nav notes-places sb-label" aria-label={t('Which notes')}>
          {places.map(([value, label, icon]) => (
            <button key={value} type="button" className={`nav-item${filter === value && !trash ? ' active' : ''}`} onClick={() => (showTrash(false), onFilter(value))}>
              {icon}
              <span className="sb-label">{label}</span>
              <span className="count">{live.filter((n) => inFilter(n, value, me)).length || ''}</span>
            </button>
          ))}
          {deleted.length > 0 && (
            <button type="button" className={`nav-item${trash ? ' active' : ''}`} onClick={() => showTrash(true)}>
              <Trash2 size={17} />
              <span className="sb-label">{t('Recently deleted')}</span>
              <span className="count">{deleted.length}</span>
            </button>
          )}
        </nav>
      </>
    );

  // v2, the middle column: the place's name, the search, and its notes (or Recently deleted).
  if (!phone && part === 'list')
    return (
      <aside className="notes-listcol" aria-label={t('Notes')}>
        <header className="nlc-head">
          <h2>{trash ? t('Recently deleted') : (places.find(([v]) => v === filter)?.[1] ?? t('All notes'))}</h2>
        </header>
        {!trash && <div className="nlc-search">{searchBox}</div>}
        <div className="nlc-scroll">
          {trash ? (
            trashView
          ) : (
            <nav className="nav notes-nav" aria-label={t('Notes')}>
              {list}
            </nav>
          )}
        </div>
        {sheets}
      </aside>
    );

  if (!phone)
    return (
      <>
        {compose}
        {trash ? (
          <>
            <button type="button" className="nl-back sb-label" onClick={() => showTrash(false)}>
              <ChevronRight size={15} className="flip" /> {t('All notes')}
            </button>
            {trashView}
          </>
        ) : (
          <>
            {searchBox}
            <div className="notes-filters sb-label">
              <Select<string>
                value={filter}
                onChange={(v) => (v === 'trash' ? showTrash(true) : onFilter(v as NotesFilter))}
                label={t('Show')}
                className="sel-flat"
                options={[
                  { value: 'all', label: t('All notes') },
                  { value: 'private', label: t('Only me'), icon: <Lock size={13} /> },
                  { value: 'shared', label: t('Shared with me'), icon: <Users size={13} /> },
                  ...withNotes.map((c) => ({ value: `client:${c.id}`, label: c.name, group: `${term.Many}`, icon: <Dot color={c.color} /> })),
                  ...(deleted.length ? [{ value: 'trash', label: t('Recently deleted'), group: t('More'), icon: <Trash2 size={13} /> }] : []),
                ]}
              />
            </div>
            <nav className="nav notes-nav" aria-label={t('Notes')}>
              {list}
            </nav>
          </>
        )}
        {sheets}
      </>
    );

  // Phones: Apple Notes' grouped cards under date sections, Pinned first.
  const sections: { key: string; label: string; rows: typeof rows }[] = [];
  if (!looking) {
    if (pinned.length) sections.push({ key: 'pinned', label: t('Pinned'), rows: pinned });
    for (const r of rest) {
      const s = sectionOf(r.item.updatedAt);
      const last = sections[sections.length - 1];
      if (last && last.key === s.key) last.rows.push(r);
      else sections.push({ ...s, rows: [r] });
    }
  }
  const phoneList = looking ? (
    <>
      {rows.length > 0 && <div className="nl-card">{rows.map(row)}</div>}
      {!shown.length && <p className="nl-none">{query ? t('No notes with “{query}”.', { query }) : t('No notes here.')}</p>}
    </>
  ) : shown.length ? (
    sections.map((s) => (
      <section key={s.key} className="nl-section">
        <h2 className="nl-sec-head">{s.label}</h2>
        <div className="nl-card">{s.rows.map(row)}</div>
      </section>
    ))
  ) : (
    filter === 'all' ? (
      <EmptyState icon={<SquarePen size={22} />} title={t('No notes yet')} text={t('Tap the pen to write one.')} />
    ) : (
      // A filter hides them: say so and offer the way back, as on desktop.
      <EmptyState title={t('No notes in this view')} text={filter === 'shared' ? t('Notes others share with you show up here.') : undefined} action={<button type="button" className="link-btn" onClick={() => onFilter('all')}>{t('Show all notes')}</button>} />
    )
  );
  return (
    <section ref={phoneRoot} className={`notes-phone view-enter${searching || looking ? ' searching' : ''}`}>
      {/* One search: the pill at the bottom (Apple Notes); on v2 at the top, above the bar of tabs. No magnifier. */}
      <TopBar app="notes" search={false} />
      {/* While searching, the ways to narrow it sit at the top (Apple Notes' suggestions), not floating over the list. */}
      <div className={`fold nl-facets-top${searching && !query ? ' open' : ''}`}>
          <div>
            <div className="nl-facets" aria-label={t('Narrow the search')}>
              {facets.map((x) => (
                <button key={x.label + x.f.kind} type="button" className={`nl-chip${same(facet, x.f) ? ' on' : ''}`} onPointerDown={(e) => e.preventDefault()} onClick={() => setFacet(same(facet, x.f) ? null : x.f)}>
                  {x.icon}
                  {x.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      <div className={`nl-scroll${shown.length || looking ? '' : ' is-empty'}`}>{phoneList}</div>
      <div className="nl-search-dock">
        <label className="nl-search">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setSearching(true)} onBlur={() => setSearching(false)} placeholder={facet ? t('Search in {place}', { place: facets.find((x) => same(facet, x.f))?.label ?? '' }) : t('Search')} aria-label={t('Search notes')} enterKeyHint="search" />
          {(q || facet) && (
            <button type="button" className="nl-clear" onPointerDown={(e) => e.preventDefault()} onClick={() => (setQ(''), setFacet(null))} aria-label={t('Clear the search')}>
              <X size={16} />
            </button>
          )}
        </label>
      </div>
      {trash && (
        <PushScreen title={t('Recently deleted')} backLabel={t('Notes')} onBack={() => showTrash(false)}>
          {trashView}
        </PushScreen>
      )}
      {sheets}
    </section>
  );
}

function NoteRow({ n, leaving, ctx, api, active, q, phone, mixed, pinHead, onOpen }: { n: Note; leaving: boolean; ctx: NoteMenuCtx; api: NotesApi; active: boolean; q: string; phone: boolean; mixed?: boolean; pinHead?: boolean; onOpen: (find?: string) => void }) {
  const dots = useRef<HTMLButtonElement>(null);
  const menu = useActionMenu(() => noteActions(n, ctx), { title: n.title || t('Untitled') });
  const project = api.clients.find((c) => c.id === n.clientId);
  const editedBy = n.updatedBy && n.updatedBy !== api.me ? api.users.find((u) => u.id === n.updatedBy)?.name.split(' ')[0] : '';
  const snip = snippetAround(n, q);
  const edit = ctx.canEdit(n);
  const shared = n.visibility === 'team';
  const phoneFace = (
    <div className="note-item nl-row lp" {...menu.bind} onClick={() => onOpen(q || undefined)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(q || undefined)}>
      {shared && <Users size={14} className="nl-shared" aria-label={t('Shared')} />}
      <strong className="nl-title">{n.title || t('Untitled')}</strong>
      <span className="nl-line">
        <span className="nl-when">{whenShort(n.updatedAt)}</span>
        {q && snip.hit ? (
          <span className="nl-first">
            {snip.before}
            <mark>{snip.hit}</mark>
            {snip.after}
          </span>
        ) : (
          <span className="nl-first">{firstLine(n)}</span>
        )}
      </span>
      {mixed && project && (
        <span className="nl-proj">
          <Dot color={project.color} />
          {project.name}
        </span>
      )}
    </div>
  );
  const face = phone ? phoneFace : (
    <div className={`note-item lp${active ? ' active' : ''}`} {...menu.bind} onClick={() => onOpen(q || undefined)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(q || undefined)} title={n.title || t('Untitled')}>
      <span className="ni-title">
        {/* Under the Pinned heading the heading says it; private is the default, so no lock on every row. */}
        {n.pinned && !pinHead && <Pin size={16} aria-label={t('Pinned')} />}
        <strong>{n.title || t('Untitled')}</strong>
      </span>
      <small>
        {editedBy ? t('{when} by {name}', { when: whenShort(n.updatedAt), name: editedBy }) : whenShort(n.updatedAt)}
        {project ? ` · ${project.name}` : ''}
      </small>
      <span className="ni-snip">
        {snip.before}
        {snip.hit && <mark>{snip.hit}</mark>}
        {snip.after}
      </span>
      <button
        ref={dots}
        type="button"
        className="ni-more"
        aria-label={t('Actions for {title}', { title: n.title || t('Untitled') })}
        onClick={(e) => {
          e.stopPropagation();
          menu.openFrom(dots);
        }}
      >
        <MoreHorizontal size={16} />
      </button>
    </div>
  );
  return (
    <>
      {phone ? (
        <SwipeRow
          leaving={leaving}
          className="note-swipe"
          start={edit ? [{ id: 'pin', label: n.pinned ? t('Unpin') : t('Pin'), icon: n.pinned ? PinOff : Pin, tone: 'accent', done: n.pinned ? t('Unpinned') : t('Pinned'), run: () => (api.patch(n.id, { pinned: !n.pinned }), () => api.patch(n.id, { pinned: !!n.pinned })) }] : []}
          end={[
            ...(edit ? [{ id: 'move', label: t('Move'), icon: FolderInput, tone: 'neutral' as const, run: () => ctx.move(n) }] : []),
            ...(ctx.canDelete(n) ? [{ id: 'delete', label: t('Delete'), icon: Trash2, tone: 'danger' as const, removes: true, run: () => ctx.remove(n) }] : []),
          ]}
        >
          {face}
        </SwipeRow>
      ) : (
        <div className={leaving ? 'row-leaving' : undefined}>{face}</div>
      )}
      {menu.menu}
    </>
  );
}

/** Notes deleted in the last 30 days: open, put back or delete for good. */
function RecentlyDeleted({ notes, api, onOpen }: { notes: Note[]; api: NotesApi; onOpen: (id: string) => void }) {
  const rows = useLeaving(notes, (n) => n.id);
  const allBtn = useRef<HTMLButtonElement>(null);
  // Apple Notes' Delete All, behind one confirming tap.
  const all = useActionMenu(() => [{ label: tn(notes.length, 'Delete {n} note for good', 'Delete {n} notes for good'), icon: Trash2, danger: true, run: () => notes.forEach((n) => api.purge(n.id)) }], { title: t('Delete all for good? This can’t be undone.') });
  return (
    <div className="nl-deleted">
      <div className="nl-deleted-head">
        <p className="nl-deleted-note">{t('Deleted notes stay here for {n} days, then they’re gone for good.', { n: KEEP_DAYS })}</p>
        {notes.length > 1 && (
          <button ref={allBtn} type="button" className="link-btn danger nl-delete-all" onClick={() => all.openFrom(allBtn)}>
            {t('Delete all')}
          </button>
        )}
      </div>
      {all.menu}
      {rows.map(({ item: n, leaving }) => (
        <DeletedRow key={n.id} n={n} leaving={leaving} api={api} onOpen={() => onOpen(n.id)} />
      ))}
      {!notes.length && <p className="nl-none">{t('Nothing deleted lately.')}</p>}
    </div>
  );
}

function DeletedRow({ n, leaving, api, onOpen }: { n: Note; leaving: boolean; api: NotesApi; onOpen: () => void }) {
  const left = Math.max(0, KEEP_DAYS - Math.floor((Date.now() - Date.parse(n.deletedAt ?? '')) / 86_400_000));
  const actions: SheetAction[] = [
    { label: t('Put back'), icon: RotateCcw, run: () => api.restore(n.id) },
    { label: t('Delete for good'), icon: Trash2, danger: true, group: 'end', run: () => api.purge(n.id) },
  ];
  const menu = useActionMenu(actions, { title: n.title || t('Untitled') });
  // A swipe never deletes for good by itself: it asks first.
  const confirm = useActionMenu([{ label: t('Delete for good'), icon: Trash2, danger: true, run: () => api.purge(n.id) }], { title: t('Delete “{title}” for good?', { title: n.title || t('Untitled') }) });
  return (
    <SwipeRow
      leaving={leaving}
      className="note-swipe"
      start={[{ id: 'back', label: t('Put back'), icon: RotateCcw, tone: 'ok', removes: true, run: () => api.restore(n.id) }]}
      end={[{ id: 'gone', label: t('Delete'), icon: Trash2, tone: 'danger', run: () => confirm.openAt(innerWidth / 2, innerHeight) }]}
    >
      <div className="note-item deleted lp" {...menu.bind} role="button" tabIndex={0} onClick={onOpen}>
        <span className="ni-title">
          <strong>{n.title || t('Untitled')}</strong>
        </span>
        <small>
          {t('Deleted {when}', { when: relative(n.deletedAt ?? '') })} · {left ? tn(left, '{n} day left', '{n} days left') : t('goes today')}
        </small>
        <span className="nl-deleted-acts">
          <button type="button" className="ghost-btn sm" onClick={(e) => (e.stopPropagation(), api.restore(n.id))}>
            <RotateCcw size={14} /> {t('Put back')}
          </button>
          <button type="button" className="ghost-btn sm nl-del-good" onClick={(e) => (e.stopPropagation(), api.purge(n.id))}>
            <Trash2 size={14} /> {t('Delete')}
          </button>
        </span>
      </div>
      {menu.menu}
      {confirm.menu}
    </SwipeRow>
  );
}
