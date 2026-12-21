# Building v2 (Clear glass) from the boards

Started 21 December 2026 on branch `v2-clear-glass`. The spec is the ElkiyaCraft file "Sprint2go Design System v2, Clear glass"
(4e08c5dbca6cab02); renders of every board sit in `design/ds2/renders/`.

## How

Clear glass lives at **/v2** while it is tried out (from 21 Dec 2026). The app at / and v1 at /v1 stay exactly as they
are. /v2 is the app at / (`teamV2`, `html.s2v2`) with one more layer on top: `glass` in `src/surface.ts` (true only
under /v2) adds `html.s2glass`, keeps every link under /v2 (`routeBase` in `src/tryOut.ts`, `appHome`), and the server
no longer sends /v2 to / (`oldV2Address` in server/index.ts). Every feature and its logic stays.

- The console: /admin/v2 (`adminGlass` in `src/surface.ts`), styles in `src/v2-admin.css`, the rail and the group
  sidebars in `src/admin/GlassShell.tsx`. /admin and /admin/v1 stay as they are.
- The landing page: /v2 for people signed out (on the marketing site, sprint2go.com/v2), and /v2/welcome always.
  `src/landing/glass/` (GlassLanding.tsx, copy.ts in English and Indonesian, glass.css); `src/landing/main.tsx`
  picks it by address. The page at / stays. Its Start free trial goes to /v2/signup, which opens sign-up on Clear glass.

- Tokens: `src/tokens.css`, the `:root.s2glass` block at the end (light and dark). Nowhere else.
- Styles that only Clear glass sees: `src/v2-glass.css`, `v2-parts.css`, `v2-apps.css`, `v2-phone.css`, every rule
  under `.s2glass`. They load only on /v2 (`src/main.tsx`).
- Markup changes that the boards need (a new rail order, a top bar part, a moved menu item) check `glass` from
  `src/surface.ts`.
- When Clear glass replaces the app at /: point `glass` at `teamV2`, and make /v2 send people to / again.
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
- Phase 6, first pass (Settings, boards 05 and 07.16):
  - Computer: one Settings sidebar in five groups, You, Apps, Company, Billing and Help (src/components/SettingsV2.tsx).
    The group you are in is open, the others fold. It replaces the You / Company switch and the header; the company
    switch sits under Company when there are several; Sign out is at the bottom. Each page keeps its tabs (Mail's pages
    are tabs of Mail).
  - Pages are cards on the grey ground: every heading starts a card (SetCards), blocks are their own cards, fields sit
    two to a row when the card is wide enough (a container query), lists and notices inside a card have no frame.
  - Phone: one list in the same order (your card, the company, You, Apps, Company, Billing, Help, Sign out), no switch.
  - Every page was opened; nothing was cut. Clash scan at 1440, 1024 and 768 (light and dark) and on phones at 375 and
    390: clean. v1 at /v1 unchanged.
  - Second pass (21 Dec): one page per app in Settings › Apps, each with the settings that already exist for it. Chat
    (celebrations, a new GIFs switch, who makes channels, history, WhatsApp), Calendar (company holidays, a link to the
    time zone), Projects (start, see all, invite guests, links to the name and Guest access), Tables (change and delete),
    Drive (links to storage and import; hidden in the demo). Each app's gear opens its own page. "Apps & chat" is
    "Company apps" here. The settings keep their old places too.
  - Not built yet (new features on the boards, nothing behind them yet): pages for Notes and Vault; time zone, working hours and status on the profile; Language and region as its own page; the side column of
    small cards; Billing pages split into Plan, Usage and Invoices. Billing, AI, Security and Import were not seen: the
    demo company leaves them out.
- Interface size: Clear glass (/v2) defaults to 100% on a computer, like the boards (21 Dec). / and v1 keep 125%. A size someone picked in Settings stays.

## Waiting on the owner

The 14 questions on board 11.2 (prices, notetaker hours, the trial's end, guests, Projects on the rail and more). Until they
are answered, the code keeps today's behaviour and the boards' placeholders stay out of the live app.
- Phase 8, the console at /admin/v2: the top bar, a rail of six groups (Today, Support, Customers, Business, System,
  Team) and each group's sidebar with every page and tab of the console, so nothing moved out of reach. Pages sit on
  the window's ground with white cards. A list's views fit their row: the chips that fit, the rest under More.
  Phones keep the console's own menu. Checked on 28 pages at 1440, 1024, 768 and 375, light and dark.
- Phase 9, the landing page at /v2 (boards 10.1 to 10.13): hero with the Meetings picture, proof, notetaker, apps,
  AI, clients, email, pricing (AI included or own keys, monthly or yearly; one plan at a time on phones), FAQ, the
  final call and the footer; the phone menu sheet and the 14 days free bar. Prices, add-ons and notetaker hours come
  from `src/data/pricing.ts`. Left out until they exist: privacy, terms and a contact route (no pages or address yet).
- Phase 7, sign-in and sign-up (boards 08.2 to 08.10), on /v2 and /admin/v2 only (`src/components/SignInGlass.tsx`,
  `src/v2-auth.css`; the app at / keeps its own): choose an account, sign in, forgot password, sign-up with the team's
  day beside it, the six-box code, two-step at the door and the invite. Errors sit under their own field. Google and
  Microsoft show switched off as Coming soon until they are built. Left out: the Terms checkbox (no terms page yet) and
  keeping a plan picked on the landing page (sign-up doesn't take a plan yet). Checked at 1440, 1024, 768 and 375, in
  English and Indonesian, light and dark. The two-step screens use the same card but weren't seen live (no local
  account with two-step on).
- Phase 7, company setup (boards 08.14 to 08.22), on /v2 and /admin/v2 only (`src/components/SetupGlass.tsx`,
  `src/setupMark.ts`, styles in `src/v2-auth.css`; the app at / keeps its own wizard): a welcome card first (the setup
  no longer opens by itself), then six steps with a step list: Company, Apps, Email, Calendar, Team and Plan. The
  company is made when step 1 ends, so closing never loses it and later steps save for real: calendar links are added
  on the server, public holidays go on for everyone, invites give a link to copy (not emailed yet). Where the setup
  stopped is kept in this browser and it opens there again; skipped steps stay in Home's Finish setting up. New field:
  company size. Industries stay the existing six. No trial reminder is promised (none exists yet). Checked at 1440,
  1024 and 375, English and Indonesian, light and dark.
- The phone start (board 07.0), on /v2 phones only (`src/mobile/StartTop.tsx`, the `start` view of
  `src/mobile/Launcher.tsx`, styles at the end of `src/v2-phone.css`): the phone opens on Home, the computer's Home in
  one column (greeting, Up next, Needs you, Today, then the cards this person has on the computer), with the company
  switcher top left and search, Ask AI, the bell and you on the right. A bottom bar (Home, Mail, Chat, Tasks, More)
  with the + beside it, so it never covers a row. The app grid, Edit and Continue where you left off moved to More.
  Inside an app the bar keeps its own places with names under the icons, its last tab is More, and the + floats above
  it (five names need the full width). /home on a phone opens the start. Checked at 375 and 390, light and dark.
- One system on phones (board 07.0b), on /v2 only: the same bar in every app, Settings and Vault included (Home, Mail,
  Chat, Tasks, More; icons only, each named for screen readers; unread is the company colour's dot), with the + beside
  it on every screen (always a plus; an app without its own create opens New). An app's places, its old bottom bar in
  the same order, are tabs under its title (`src/mobile/ViewTabs.tsx`). Calendar has no stripes: schedule rows show
  the calendar's colour as a dot, grid blocks are a tint with the words in its deep shade (desktop too). Fixed with
  it: framed fields in dialogs get 12 px inside (the event title touched its border), and Meetings' At a glance has
  one 32 px line per fact.
- Rows on phones (board 07.0b), /v2 only: every list is white cards inset 16 on the grey ground, a 32 lead, the
  divider from the words. Mail groups by day (Today, Yesterday, Previous 7 days, then months; `src/dateSections.ts`,
  shared with Notes) with 32 avatars; Chat's channels show their last message like DMs, and DMs sit in a card; Drive's
  files sit in a card with 32 tiles. Fixed with it: Drive's folded select bar no longer leaves a 52 px gap, and
  Drive's list no longer takes Mail's 240 px minimum (shared `.dp-list` class).
- The title opens the app's sidebar (board 07.0b), /v2 phones only: the menu button is gone, and the title (with its
  chevron) opens the drawer that holds every place the old title list had plus the app's settings. Apps that draw
  their own title use `TopBarTitle` (`src/mobile/TopBar.tsx`); Calendar's month opens its drawer, which now starts with
  the month picker the title used to open. Screens without a sidebar (Home, Vault, Settings) keep what they had.
- Every phone drawer uses one row system (21 Dec audit, two swarms): rows 48 tall from x 8 and 288 wide, the icon on
  x 16, the label on x 48, headings 12/600 with their words on x 48, no sideways scroll and no scrollbar taking width.
  Mail and Calendar follow it too; two-line rows are 64. Drawers act as dialogs: Escape closes, Tab stays inside,
  focus goes back to the title. In dark, the selected row's text reads at 7:1. On touch, a row's "..." stays shown
  with a 44 tap. Chat's Away row is a plain row; Notes hides empty counts; Projects' chips sit under their heading.
  Desktop sidebars put every icon in one 18 column, so labels and headings start at +38. Chat tabs at 768 fade where
  they scroll. Home's top buttons are 44 x 44.
- The browser's own controls follow the system on every surface (`src/system.css`): thin round scrollbars without
  arrows, sliders, number fields without spinners, the search clear button, colour wells, the fold arrow of
  `<details>`, autofill and text selection.

