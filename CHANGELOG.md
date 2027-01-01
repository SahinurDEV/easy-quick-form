# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Landing page.** Someone who is not signed in now gets a product page at `/` instead
  of the sign-in box: a small working builder, examples of conditional logic, the summary
  and form languages, and how to self-host. It is in English and বাংলা, works on a phone
  and in dark mode, and a new visitor sees it without waiting for the API. Signed-in
  owners still get the builder at `/`.
- **Click to add in the builder.** An element can be clicked as well as dragged, and the
  builder fits on a phone.
- A logo and icon, one typeface (Figtree), and a description and image for shared links.
- Dependency overrides for the open `cross-spawn`, `js-yaml`, `semver` and `minimatch`
  advisories; `pnpm audit` reports none.
- **Interface translations: English and বাংলা (Bangla).** A language switch next to the
  theme switch changes the app (sign-in, builder, My Forms and its dialogs, settings,
  messages); it starts from the browser's language, falls back to English and is
  remembered in the browser. Separately, every form has a **Form language** (My Forms →
  row menu → Limits & protection): Auto (the respondent's browser), English or বাংলা,
  for the texts the form page adds on its own (Submit, Next / Back, "Step 2 of 4",
  required and upload messages, the default closed and thank-you texts, the Turnstile
  note). It is stored as `submission.language`, validated by the server, written only
  by the owner and returned by `GET /forms/:id` as `language`. An embedded form takes
  `&lang=bn` or `&lang=en`, which wins over the setting. What the owner wrote is
  never translated. In Bangla, numbers and dates of the interface use Bangla digits
  ("ধাপ ২ / ৪"), `<html lang>` is set, and Bangla text is drawn with Noto Sans Bengali.
  Texts live in typed dictionaries under `client/src/i18n` (a missing key does not
  compile, and a test compares the languages), loaded per language on demand: a form
  page downloads the form texts of one language and none of the app's. See "Languages"
  in the README and "Adding a language" in CONTRIBUTING.
- Errors of the public form endpoints now carry a stable `code` next to `message`
  (`FORM_CLOSED`, `REQUIRED_FIELDS`, `TURNSTILE_FAILED`, `TURNSTILE_UNAVAILABLE`,
  `FILES_UNAVAILABLE`, `UPLOADS_UNAVAILABLE`, `UPLOAD_TOO_LARGE`,
  `UPLOAD_TYPE_NOT_ALLOWED`, `UPLOAD_EMPTY`), so the form page can say it in the
  respondent's language. `message` is unchanged. `GET /forms/:id` also returns
  `customClosedMessage`: the owner's own closed message, or `null` when the default
  applies.
- **Multi-step forms.** A new **Page Break** element (Layout Elements) splits a form
  into steps; its text is the optional title of the step it starts. The form page then
  shows one step at a time with Back and Next, "Step 2 of 4" and a progress bar, checks
  only the current step on Next and puts the cursor on the question that is missing,
  moves the focus to the step heading when the step changes, keeps the answers in both
  directions and submits on the last step, where the Turnstile check also sits. Steps
  whose questions are all hidden by conditional logic are skipped. Page breaks are
  stored as elements of type `page-break`; the server never requires or stores an
  answer for one, and they do not appear in the summary, the table or the CSV export.
  Forms without page breaks are unchanged. The new "Job application in 3 steps"
  template shows it. See "Multi-step forms" in the README.
- **Conditional logic.** Every element in the builder can get a rule, "Show this question
  when [earlier question] [comparison] [value]", with comparisons that fit the earlier
  question: is / is not / is any of (multi-choice, dropdown, combobox), includes
  (checklist), is checked / is not checked (checkbox, switch), = ≠ < ≤ > ≥ (number),
  is empty / is not empty / equals / contains (text) and is before / is after (date). Up
  to 10 conditions are joined by "all" or "any". Only questions above can be read, and
  options are stored by id, so renaming an option keeps a rule working. A rule whose
  question or option was deleted, or whose question was dragged below, is flagged in
  the builder and ignored by the form, which then always shows the question. On the form
  page a hidden question is not rendered, not required and not sent, and loses its
  answer when it gets hidden. Rules are stored per element as `visibility`
  (`{ match, conditions: [{ source, operator, value }] }`) and evaluated by one
  implementation in `packages/validation` that the form page and the server share. See
  "Conditional logic" in the README.
- **After-submit settings** per form (My Forms → row menu → Limits & protection →
  "After submitting"): your own thank-you message (plain text, up to 500 characters),
  or a page to send people to instead, and whether to offer "Submit another response".
  The redirect address must be an absolute `http://` or `https://` address; the server
  validates it, stores it and is the only source of it (nothing in the address of the
  form page can change where people are sent), and the form names the destination
  before leaving. `GET`/`PATCH /forms/{id}/submission-settings` carry
  `thankYouMessage`, `redirectUrl` and `allowAnotherResponse`, and `GET /forms/{id}`
  reports them as `afterSubmit`.
- **Embedding.** A new **Embed** entry in the row menu on _My Forms_ gives an
  `<iframe>` snippet and the direct link. `/forms/{id}?embed=1` shows the form without
  the app header and theme switch on a transparent background (light by default,
  `&theme=dark` or `&theme=auto` to change that) and reports its height to the page
  around it, so the snippet's short script keeps the frame as tall as the form. The
  script only accepts messages from its own frame, from this app's origin and of the
  expected shape. See "Embedding a form" in the README.
- **Response summary and table** in the responses dialog. A "Summary" tab shows the
  total, responses per day for the last 30 days and, per question, counts and
  percentages (choice questions), minimum, maximum, average and median (numbers), the
  range (dates), the latest answers (text) and the number of files (uploads). A
  "Table" tab shows one row per response, 20 per page. Both are computed and paged by
  the server: new owner-only `GET /forms/{id}/responses/summary`, and
  `GET /forms/{id}/responses` takes optional `page` and `pageSize`. The summary needs
  MongoDB 5.2 or newer.
- **Spam protection and response limits** for public forms. Submissions are limited to
  100 per 10 minutes per IP address (new optional `SUBMIT_RATE_LIMIT`); the form page
  carries a hidden honeypot field and a time-to-submit check, and submissions that trip
  them are answered like a success but not stored or announced; and each form can
  require a Cloudflare Turnstile check when the new optional `TURNSTILE_SITE_KEY` and
  `TURNSTILE_SECRET_KEY` are set on the server. Owners can close a form after a number
  of responses or at a date and time and write their own "form closed" message (My
  Forms → row menu → Limits & protection). The response limit is enforced atomically,
  and closed forms refuse file uploads as well. New endpoints:
  `GET /forms/protection-config` (public) and
  `GET`/`PATCH /forms/{id}/submission-settings` (owner only). See "Spam protection and response
  limits" in the README.
- **File upload** form element: respondents can attach images, PDFs or documents (CVs,
  photos, receipts). The builder sets the allowed kinds, the largest file and how many
  files (1-5) a response may carry. Uploads are accepted from a fixed allow-list only
  (extension, declared type and file content must agree), stored on the server's disk
  under random names outside the public folder, and can only be downloaded by the form
  owner from the responses dialog; the CSV export lists the file names. Deleting a form
  or an account deletes its files, and files that were never submitted are removed
  after a day. New endpoints: `GET /forms/upload-config`,
  `POST /forms/{id}/uploads/{elementId}` (public, 30 per 10 minutes per IP) and
  `GET /forms/{id}/responses/{responseId}/files/{fileId}` (owner only). New optional
  server settings `UPLOAD_DIR`, `UPLOAD_MAX_FILE_MB`, `UPLOAD_TOTAL_LIMIT_MB` and
  `UPLOAD_ORPHAN_HOURS`; Docker keeps the files in a new `uploads` volume. See
  "File uploads" in the README.
- Form templates: a "Start from template" picker on the Create Form page fills the
  builder with a contact form, feedback survey, event registration or simple quiz. It
  asks before replacing a form you have already started (#104).
- Response notifications per form (My Forms → row menu → Notifications): an email to
  the form owner for each new response (needs the new optional `SMTP_*` server
  variables; off by default) and a webhook that receives the response as JSON, signed
  with HMAC-SHA256 in `X-EQF-Signature`. Webhook URLs must resolve to a public
  address. New endpoints under `/forms/{id}/notifications`.
- Self-hosted continuous deployment in `deploy/`: production Compose overrides, nginx
  site, and a systemd timer that deploys each commit on `main` after CI passes, with a
  health check and automatic rollback. The live demo moved to https://eqf.sahinur.dev.
- Welcome message for first-time contributors, CODEOWNERS, and a Discussions link in
  the issue chooser.

### Changed

- On the form page, an error the page does not know is now shown as a general
  "could not submit" message in the language of the form, instead of the server's
  English text. The owner's own closed message is still shown as written.
- On phones, the form page shows Clear and Submit only below the questions (they were
  also squeezed into the header).
- Dates in My Forms and in the responses views are written by the browser in the
  language of the interface (for example "Dec 1, 2026, 10:02 AM"); the `dayjs`
  dependency of the client is gone.
- **`POST /forms/{id}/responses` now checks required questions.** Until now only the
  form page did. The server applies the form's conditional logic to the submitted
  answers, drops answers to questions that are hidden for them, and answers 400 when a
  required question that is shown has no answer. Scripts that post responses directly
  must send `elementId` with each answer and answer every required question.
- The responses table and the CSV export put each answer in the column of its form
  element, so two questions with the same wording stay in their own columns when a
  response lacks one of them.
- After a response is sent the public form now shows a thank-you panel in place of the
  questions (it used to keep the filled-in form and show a toast).
- Only public form pages can be shown inside other sites. The client's nginx
  (`client/nginx.conf`) now sends `X-Frame-Options: SAMEORIGIN` and
  `Content-Security-Policy: frame-ancestors 'self'` for every other page, and the app
  itself refuses to render sign-in, the builder, My Forms and settings inside a frame
  of another site. Nothing to change in the host nginx; see `deploy/README.md`.
- Server: responses are indexed by form and time (`{ form: 1, createdAt: 1 }`). The
  index is built when the server starts.
- The responses dialog is wider, and the existing view is now its "One by one" tab.
- A form that takes no responses (switched off, past its closing time or full) now
  shows a "closed" notice instead of its questions, and `GET /forms/{id}` reports
  `closed`, `closedMessage` and `turnstileRequired`. `POST /forms/{id}/responses`
  answers 429 beyond the rate limit, and the public form now shows the server's reason
  when a submission is refused.
- Server: `PATCH /forms/{id}` rejects `elements` that are not a list, and saving a form
  validates the settings of its file upload elements.
- Stored response entries now also carry the `elementId` the client sends.
- Client: Tiptap 2 → 3 (`@tiptap/*` 3.35) for the rich-text element and the label editor.
  The bubble and floating menus now use Floating UI instead of Tippy.js, Placeholder
  comes from `@tiptap/extensions` and Underline from the StarterKit. Tiptap majors are no
  longer on hold in Dependabot (#105).
- Server: `PATCH /forms/{id}` now only accepts `name`, `elements` and `isActive`;
  other fields in the body are ignored.

### Removed

- Vercel deployment (`vercel.json` files, the serverless entry `server/api/index.js`,
  the `vercel-build` script) and the old Netlify origin in the CORS allow-list.

### Fixed

- The empty builder said "Drag a element from the right to this area" although the
  elements are on the left.
- The client Docker image now passes `VITE_SECRET_KEY` to the build, so the app no
  longer runs without a key for its stored auth state.

- Server: `findOneAndUpdate` / `findByIdAndUpdate` use `returnDocument: 'after'` instead of
  the deprecated `new: true`, so the Mongoose deprecation warning is gone (#103).
- Client: the combobox search matches option labels, so typing an option's text finds it
  (it used to search the hidden option ids).
- Client: element labels, rich-text answers and the responses dialog are readable in the
  dark theme (the editors now use `dark:prose-invert`). The label editor's bubble menu uses
  theme colours, so an active Bold/Italic/… toggle no longer shows as a blank white square,
  and the rich-text block type select no longer logs a "changing from controlled to
  uncontrolled" warning inside a code block.

## [1.0.0] - 2026-11-18

First tagged release.

### Added

- Drag-and-drop form builder with rich elements (WYSIWYG editor, calendar, date-range
  picker, combobox, …), form CRUD, search, bulk delete and response viewing.
- Google sign-in with JWT access tokens and rotating refresh tokens with reuse detection.
- Profile pictures via ImgBB, Cloudinary or local disk.
- Shared Zod validation package used by client and server.
- Swagger API docs at `/api/docs`, Docker Compose setup, Vercel deployment.
- Vitest + Supertest test suites and GitHub Actions CI.

### Changed

- Zod 4 for the shared validation schemas (#84).
- Vite 7, Vitest 4, TypeScript 5.9 and patched transitive dependencies; `pnpm audit`
  down from 29 to 5 advisories (#83).
- Client linting moved to an ESLint 9 flat config with eslint-plugin-react-hooks 7 (#86).
- Removed the redundant `@types/uuid` stub (#85).
- Vite 8 (Rolldown) with a function-form `manualChunks` (#92, #97); jsdom 31 (#93);
  TanStack Table 8.21, TypeScript 5.9 on the server, eslint-plugin-react-refresh 0.5 (#96);
  actions/checkout and actions/setup-node v7 in CI (#88, #89).
- README, issue forms and contributing guide refreshed (#87).

### Fixed

- Deleting a form now deletes its responses (#32).
- Support for Mongoose 9 (#69).
- The form builder no longer schedules a new timeout on every re-render after an
  element is dropped (#86).
- Flaky server tests in CI: test files run serially again under Vitest 4 (#95).

[Unreleased]: https://github.com/SahinurDEV/easy-quick-form/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/SahinurDEV/easy-quick-form/releases/tag/v1.0.0
