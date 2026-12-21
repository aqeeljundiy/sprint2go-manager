# Building v2 (Clear glass) from the boards

Started 21 December 2026 on branch `v2-clear-glass`. The spec is the ElkiyaCraft file "Sprint2go Design System v2, Clear glass"
(4e08c5dbca6cab02); renders of every board sit in `design/ds2/renders/`.

## How

v2 at / is v1's own screens and components with a layer on top (`src/surface.ts` adds `html.s2v2`). Clear glass goes into
that layer and into the shared components, so every feature and its logic stays, and v1 at /v1 stays exactly as it is.

- Tokens: `src/tokens.css`, a `:root.s2v2` block (light) and `:root.s2v2[data-theme='dark']` (dark). Nowhere else.
- Styles that only v2 sees: `src/v2.css` and new files under `src/v2/`, every rule under `.s2v2`.
- Markup changes that the boards need (a new rail order, a top bar part, a moved menu item) check `v2` from `src/surface.ts`.
- Nothing is cut. When a board moves something, the old place points to the new one until the move is checked.

## Phases

| Phase | What | Boards |
|---|---|---|
| 1 | Foundations: colour, surfaces, type, radius, shadows; no gradients; primary buttons navy, blue only for unread, links, focus, the logo and AI. | 01.1 to 01.6 |
| 2 | Shell: the pinned rail (Home, Mail, Chat, Calendar, Tasks, Meetings, More), the top bar (company, scoped search, Ask AI, bell, you), the account menu, the phone top bar and tab bar. | 04.1 to 04.11 |
| 3 | Components: buttons, fields, pickers, rows, cards, tags, counts, menus, dialogs, sheets, toasts, empty and loading states. | 02.1 to 02.7, 03 |
| 4 | Apps on a computer, one at a time: Home, Mail, Chat, Meetings, Calendar, Tasks, Projects, Notes, Drive, Tables, Vault, People. | 06 |
| 5 | Apps on a phone. | 07 |
| 6 | You and settings. | 05 |
| 7 | Onboarding and sign-in. | 08 |
| 8 | The operator console at /admin. | 09 |
| 9 | The landing page. | 10 |

Each phase: build, check at 375, 768, 1024 and 1440 in light and dark against the boards, run `npm run build` and
`node scripts/ui-tokens-check.mjs`, then show the owner. Nothing is committed or deployed until the owner says so.

## Progress

- Phase 1 and 2: done (src/tokens.css, src/v2-glass.css, src/components/DeskTopBar.tsx, AppRail top mode).
- Phase 3: done (src/v2-parts.css): buttons, fields, tabs, chips, sidebar rows, counts, menus, dialogs, toasts.
- Phase 4, first pass (src/v2-apps.css plus small v2-only code changes):
  - Mail: six folders, the rest under More; the quick filters fold under a funnel; the star has its own place.
  - Home: 24/700 greeting with the date and what needs you on one line; no second search; quiet Needs you rows.
  - Tasks: the plain-words field always sits above the list; its foot folds open when you type.
  - Projects: flat tinted covers and a progress bar on each card.
  - Notes: one row per place (All notes, Only me, Shared with me, each project, Recently deleted).
  - Drive: file tiles tinted by type. Chat: the day line is plain words. Calendar: tasks to plan are plain rows.
  - Holidays default to slate, not red. Selected items are a neutral wash everywhere.
- Phase 4, second pass: done.
  - Notes in three columns: places in the sidebar, the list in its own column, the open note.
  - Vault as a table (name, username, password, 2FA code with its ring, who sees it); copy buttons fade in on hover.
    Checked with sample rows only: the demo Vault needs its owner's passphrase.
  - Calendar: the now line is navy, not red. Meetings: "Your next calls" with the time first and Join, and
    "{n} meetings this month" under the title (hidden at 0). Page titles are 24/700.
  - Tables: views on their own row, tools under them. Fixed a Phase 2 clash: the top bar's .tb-search rule
    also hit the Tables search and pushed Filter, Sort and the rest off screen.
  - Teams: cards in the board's order (name, state, faces, you're in it).
  - Clash scan: 13 apps, light and dark, at 1440, 1024 and 768: nothing overlaps, wraps or scrolls sideways.
- Phase 5, first pass (phones, src/v2-phone.css plus small v2-only code changes):
  - One round create button in every app (Mail's Compose was a wide pill).
  - Lists sit in white cards on the grey ground: Home, Tasks, Chat, Projects and Tasks' Browse, Meetings, Notes.
  - Home: Done, Approve and Reply are white pills inside a 44 px tap target. Tasks: "Overdue" is plain with a red count.
  - Mail: a star shows only on starred mail. Chat: Catch up, Threads, Drafts and Saved always show as tiles.
  - Projects: "Find a project" on phones too. Meetings: soft call marks. Notes: All, Pinned and Shared tabs, search on top.
  - Computer, folded sidebar: every button is one 40 px square and the column has no scrollbar (owner's note, 21 Dec).
  - Clash scan at 375 and 390, light and dark: clean.
- Phase 5, second pass: done.
  - Calendar: Week is its own tab (Schedule, Day, Week, Month); the now line is navy on phones too.
  - Tables: Company and Projects tabs, each with its own empty state.
  - Vault: All, Company and Needs attention tabs, shown only while the Vault is open (the locked screen has none).
    Checked locked only: the demo Vault needs its owner's passphrase.
  - People (the Teams app): Teams, People and Guests tabs; the title names the tab. Guests is new: every guest of
    the projects you can see, under their project, with their role; one who asks to join is in red. A tap opens that
    project's Guests page. No create button on Guests.
  - Clash scan of every changed screen at 375 and 390, light and dark: clean.
  - Kept as is: the tab bar shows icons only (the owner chose that on 15 Oct); the names stay as labels for screen
    readers and tooltips.
- Interface size: v2 defaults to 100% on a computer, like the boards (21 Dec). v1 keeps 125%. A size someone picked in Settings stays.

## Waiting on the owner

The 14 questions on board 11.2 (prices, notetaker hours, the trial's end, guests, Projects on the rail and more). Until they
are answered, the code keeps today's behaviour and the boards' placeholders stay out of the live app.
