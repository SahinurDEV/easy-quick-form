<h1 align="center">Easy Quick Form</h1>

<p align="center">
  <b>Open-source, self-hostable drag-and-drop form builder</b> — a free Google Forms /
  Typeform alternative built with React, TypeScript, Express and MongoDB.
</p>

<p align="center">
  <a href="https://github.com/SahinurDEV/easy-quick-form/actions/workflows/ci.yml"><img src="https://github.com/SahinurDEV/easy-quick-form/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/SahinurDEV/easy-quick-form/stargazers"><img src="https://img.shields.io/github/stars/SahinurDEV/easy-quick-form?style=flat&logo=github" alt="GitHub stars" /></a>
  <a href="https://github.com/SahinurDEV/easy-quick-form/network/members"><img src="https://img.shields.io/github/forks/SahinurDEV/easy-quick-form?style=flat" alt="Forks" /></a>
  <a href="https://github.com/SahinurDEV/easy-quick-form/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22"><img src="https://img.shields.io/github/issues/SahinurDEV/easy-quick-form/good%20first%20issue?color=7057ff&label=good%20first%20issues" alt="Good first issues" /></a>
  <a href="https://github.com/SahinurDEV/easy-quick-form/commits/main"><img src="https://img.shields.io/github/last-commit/SahinurDEV/easy-quick-form" alt="Last commit" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://eqf.sahinur.dev"><b>🚀 Live demo</b></a>
  &nbsp;·&nbsp;
  <a href="#-quick-start"><b>⚡ Quick start</b></a>
  &nbsp;·&nbsp;
  <a href="https://eqf.sahinur.dev/api/docs/"><b>📚 API docs</b></a>
  &nbsp;·&nbsp;
  <a href="./CONTRIBUTING.md"><b>🤝 Contribute</b></a>
</p>

<!--
  TODO(maintainer): add a 10–20 s demo GIF (build a form → share → view responses)
  at docs/demo.gif and uncomment the block below. A demo GIF is the single biggest
  driver of stars for UI projects.

<p align="center">
  <img src="./docs/demo.gif" alt="Building a form with drag and drop in Easy Quick Form" width="900" />
</p>
-->

> ⭐ **If Easy Quick Form is useful to you, please star the repo** — it helps other
> developers find it and keeps the project going.

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB" />
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white" />
  <img alt="Express" src="https://img.shields.io/badge/Express-000000?logo=express&logoColor=white" />
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white" />
  <img alt="PRs Welcome" src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" />
</p>

---

## Why Easy Quick Form?

- **Own your data** — self-host it with one `docker compose up`; responses live in your MongoDB.
- **Free and MIT-licensed** — no response limits, no paywalled field types.
- **A real-world full-stack TypeScript reference** — Google sign-in with refresh-token
  rotation, shared Zod schemas between client and server, TanStack Query/Table, dnd-kit,
  Tiptap, Swagger docs, Vitest + Supertest tests and CI. Great for learning the MERN stack.

|                                 | Easy Quick Form | Google Forms | Typeform |
| ------------------------------- | :-------------: | :----------: | :------: |
| Open source (MIT)               |       ✅        |      ❌      |    ❌    |
| Self-hostable (Docker)          |       ✅        |      ❌      |    ❌    |
| Drag-and-drop builder           |       ✅        |      ✅      |    ✅    |
| Responses stored in your own DB |       ✅        |      ❌      |    ❌    |
| Free, unlimited responses       |       ✅        |      ✅      |    ❌    |

## ⚡ Quick start

```bash
git clone https://github.com/SahinurDEV/easy-quick-form.git
cd easy-quick-form
docker compose up --build   # MongoDB + API + client → http://localhost:8080
```

You need a Google OAuth client ID for sign-in — see [Getting started](#getting-started)
for the full setup without Docker.

## Features

- 🔐 **Sign in with Google** (Google-only auth; no passwords to manage), backed by JWT access tokens and refresh tokens with reuse detection and rotation.
- 🚪 Logout and delete account.
- 🖼️ Profile-picture upload with drag-and-drop and cropping.
- 🧱 **Drag-and-drop form builder** with many element types.
- 🔎 Full **CRUD** and search over forms.
- 📊 Form submission and response viewing.
- 🔔 **Response notifications** per form: an email to the owner and/or a signed webhook (see [Response notifications](#response-notifications)).
- 🧩 **Embed forms** in your own site with an auto-resizing `<iframe>`, and choose a thank-you message or a redirect after submitting (see [Embedding a form](#embedding-a-form)).
- 🧰 Rich form elements — WYSIWYG editor, calendar, date-range picker, and more.
- 🔀 **Conditional logic**: show a question only when earlier answers call for it, checked again by the server (see [Conditional logic](#conditional-logic)).
- 🪜 **Multi-step forms**: a Page Break element splits a form into steps with Back / Next and a progress bar (see [Multi-step forms](#multi-step-forms)).
- 🌐 **English and বাংলা**: the app has a language switch, and every form has a "Form language" for the texts respondents see (see [Languages](#languages)).
- 📎 **File upload** element: respondents attach images, PDFs or documents; only the form owner can download them (see [File uploads](#file-uploads)).
- 🪵 Centralized error logging and consistent error handling / user feedback.

> **Note:** profile pictures are uploaded to ImgBB when `IMGBB_API_KEY` is set, otherwise
> to Cloudinary when the `CLOUDINARY_*` env vars are set, and otherwise to the server's
> local disk (fine for local development and single-server installs).

## Tech stack

| Layer        | Technologies                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend** | React, TypeScript, Tailwind, ShadcnUI, React Hook Form, Zod, React Router, DND Kit, TanStack Query/Table, Tiptap, React Dropzone, React Easy Crop, Zustand |
| **Backend**  | Node, Express, TypeScript, Mongoose, Google OAuth, Multer, Sharp, JWT                                                                                      |
| **Database** | MongoDB                                                                                                                                                    |
| **Shared**   | Zod validation schemas reused across client and server                                                                                                     |

## Project structure

This is a [pnpm workspace](https://pnpm.io/workspaces) monorepo:

```
easy-quick-form/
├── client/                 # React + Vite frontend
├── server/                 # Express + TypeScript API
└── packages/
    └── validation/         # Shared Zod schemas (used by client and server)
```

## Getting started

### Prerequisites

- **Node.js** 18+
- **pnpm** — enable via Corepack (ships with Node 16.13+):

  ```bash
  corepack enable
  ```

  …or install globally: `npm install -g pnpm`

- A **MongoDB** database — e.g. a free [MongoDB Atlas](https://www.mongodb.com/atlas/database) cluster.
- A **Google OAuth client** (Google Cloud Console → APIs & Services → Credentials → OAuth client ID,
  type "Web application"). Add `http://localhost:4400` (and `http://localhost:8080` for Docker)
  as **Authorized JavaScript origins**; no redirect URIs are needed. Sign-in is Google-only, so
  this is required.

### Setup

1. **Clone and install**

   ```bash
   git clone https://github.com/SahinurDEV/easy-quick-form.git
   cd easy-quick-form
   pnpm install
   ```

2. **Build the shared validation package** (required before the first run — both apps depend on it)

   ```bash
   pnpm -F @form-builder/validation build
   ```

3. **Configure environment variables.** Copy each example file and fill it in:

   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```

4. **Run everything** (client + server together)

   ```bash
   pnpm dev
   ```

   The client runs on `http://localhost:4400` and the API on `http://localhost:8000`.

### With Docker

Bring up the whole stack (MongoDB + API + client) with one command:

```bash
docker compose up --build
```

The client is served on `http://localhost:8080`, the API on `http://localhost:8000`.
Override secrets (JWT, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) via a root `.env` file or your shell.

### File uploads

The **File Upload** element lets respondents attach files (CVs, photos, receipts). In the
builder you choose which kinds are allowed (images, PDF, documents), the largest file
size and how many files (1-5) one response may carry.

- **Allowed types** are a fixed list: JPG, PNG, GIF, WebP, PDF, DOCX, XLSX, PPTX and
  ODT. The server checks the extension, the declared type and the actual content of
  every file; anything else (SVG, HTML, scripts, executables, archives, macro-enabled
  documents, …) is refused. Files are not scanned for viruses, so treat downloads from
  strangers with the usual care.
- **Storage.** Files are stored on the server's disk under a random name, outside the
  public folder: `server/uploads` by default, or `UPLOAD_DIR`. With Docker they live in
  the `uploads` volume, so they survive rebuilds. They are never uploaded to ImgBB or
  Cloudinary.
- **Access.** There is no public link to a file. The form owner downloads it from the
  responses dialog (the API checks the owner's sign-in), and it is always sent as a
  download, never shown in the browser.
- **Limits.** `UPLOAD_MAX_FILE_MB` (default 5, at most 25) caps a single file whatever
  the form says, `UPLOAD_TOTAL_LIMIT_MB` (default 1024) caps the space all uploads
  together may use, and one address can upload 30 files per 10 minutes.
- **Clean-up.** Deleting a form or an account deletes its files. Files that were
  uploaded but never submitted are removed after `UPLOAD_ORPHAN_HOURS` (default 24).

### Conditional logic

A question (or a heading or description) can be shown only when earlier answers call for
it. In the builder, every element that has a question above it offers **Add a condition
to show this**:

> Show this question when **[earlier question] [comparison] [value]**

| Earlier question is a…             | Comparisons                                                         |
| ---------------------------------- | ------------------------------------------------------------------- |
| Multi-choice, dropdown, combobox   | is, is not, is any of                                               |
| Checklist                          | includes                                                            |
| Checkbox, switch                   | is checked, is not checked                                          |
| Number                             | =, ≠, <, ≤, >, ≥                                                    |
| Single line, multi-line, rich text | is empty, is not empty, equals, contains (upper/lower case ignored) |
| Date                               | is before, is after                                                 |

- **Several conditions** (up to 10) are joined by **all** or **any**. There are no nested
  groups.
- **Only questions above** can be read, so rules can never run in circles. If you delete
  the question a rule reads, drag it below, or delete the option it names, the builder
  flags the rule and the form **always shows** the question until you fix it: a rule
  never breaks a form.
- **Options are remembered by their id**, not their text: renaming an option does not
  break a rule.
- **Hidden means not asked.** A hidden question is not rendered, not required (a hidden
  required question never blocks submitting) and not sent. When a question gets hidden
  its answer is cleared. A question that depends on a hidden question is hidden too,
  whatever was typed there before.
- **The server decides again.** On submit it runs the same code on the submitted answers
  (`packages/validation`, shared with the form page), drops answers to questions that
  are hidden for those answers, and refuses the response when a required question that
  is shown has no answer.
- In the responses, a question that was not asked is simply absent: an empty cell in the
  table and the CSV export, and not counted in the summary of that question.

"Is not" and "≠" are true while nothing has been picked or typed yet. Dates are compared
by the day the respondent picked; for respondents in time zones beyond UTC−10 or UTC+13
that day can be off by one.

### Multi-step forms

Drag a **Page Break** (under _Layout Elements_) between two questions to split a form
into steps. Everything below a page break is the next step, and the text you type into
the page break is the title of that step (optional). A page break above the first
question only gives the first step a title.

On the form page people then answer one step at a time:

- a progress line ("Step 2 of 4", the step title and a bar) and **Back** / **Next**
  buttons; **Submit Form** is on the last step only;
- **Next** checks the required questions of the current step only, says which one is
  missing and puts the cursor there; **Back** never checks anything, and answers are kept
  in both directions;
- when the step changes, the focus moves to the step heading, so keyboard and screen
  reader users land at the top of the new step;
- a step whose questions are all hidden by [conditional logic](#conditional-logic) is
  skipped, forwards and backwards, and not counted in "Step 2 of 4";
- file uploads stay attached when you move between steps (the form waits for a running
  upload before it leaves the step), the Turnstile check appears on the last step, and an
  embedded form reports its new height when the step changes.

A page break is never a question: it is not part of a response and does not appear in the
summary, the table or the CSV export. Forms without page breaks look and work as before.
The **Job application in 3 steps** template is a ready-made example.

### Viewing responses

**Show Responses** in a form's row menu on _My Forms_ has three views:

- **One by one** — each response as it was submitted, with file downloads.
- **Summary** — the total, responses per day for the last 30 days, and per question:
  counts and percentages for choice questions (multiple choice, dropdown, combobox,
  checklist, checkbox, switch), minimum, maximum, average and median for numbers, the
  range for dates, the number of answers and the latest few for text, and the number
  of files for uploads. The numbers are computed in MongoDB (5.2 or newer), so the
  summary stays fast with thousands of responses. A question keeps its numbers when
  you reword it; questions you removed are listed last.
- **Table** — one row per response and one column per question, 20 per page, newest
  first.

**Download CSV** exports every response in any of the views.

### Spam protection and response limits

Public forms need no account to answer, so every form is protected, and each form has a
**Limits & protection** entry in its row menu on _My Forms_:

- **Rate limit.** One IP address can submit 100 responses per 10 minutes, over all
  forms (`SUBMIT_RATE_LIMIT` changes the number). That leaves room for a classroom or
  an office behind one address answering at the same time, and holds a script to one
  response every 6 seconds on average. Behind a reverse proxy set `TRUST_PROXY=1`, or
  every visitor shares the proxy's address.
- **Honeypot.** The form page has a field that people cannot see, reach with the
  keyboard or hear in a screen reader, and it reports how long the form was on screen.
  A submission with that field filled in, or sent less than a second after the form
  appeared, gets the normal "submitted" answer but is not stored and triggers no
  notification. This stops simple bots only; requests without the two fields (your own
  API clients) are accepted as before.
- **"I am human" check.** Optional [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/),
  switched on per form. It needs `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` on
  the server (`server/.env`, or the root `.env` for Docker); without them the switch
  is shown disabled. The server verifies every token with Cloudflare and refuses the
  submission when the token is wrong or Cloudflare cannot be reached. Only the site
  key is ever sent to browsers.
- **Limits.** Close the form after a number of responses, at a date and time, or
  both, and write the message visitors see instead of the questions once it is
  closed (also used when you switch the form off). The response limit is exact, even
  when many people submit at the same moment. A closed form refuses file uploads too.

### After submitting

The same **Limits & protection** dialog has an **After submitting** section:

- **Thank-you message.** Your own text in place of "Your response has been recorded."
  It is plain text (up to 500 characters); markup in it is shown as written.
- **Redirect.** Or send people to a page of yours. The address must start with
  `http://` or `https://`. It is checked and stored by the server, and that stored
  address is the only place people can be sent: nothing in the link to the form can
  change it. The form names the destination for a moment before leaving.
- **Submit another response.** Show or hide the link that brings back the empty form.

### Embedding a form

**Embed** in a form's row menu on _My Forms_ gives you an `<iframe>` snippet to paste
into your own site, and the direct link.

- The embedded form (`/forms/<id>?embed=1`) has no app header and no theme switch,
  and its background is transparent, so your page shows through around the questions.
- It is light by default. Add `&theme=dark` after `embed=1` for a dark page, or
  `&theme=auto` to follow the visitor's device.
- The form tells the page around it how tall it is, and the short script in the
  snippet resizes the frame to fit (also after submitting). The script ignores every
  message that does not come from its own frame and from your Easy Quick Form address,
  and does nothing but set the height. Without the script (for example where your
  site builder strips scripts) the form still works at the fixed height of the frame.
- The form's own texts follow its "Form language". Add `&lang=bn` or `&lang=en` after
  `embed=1` to choose the language for one page of yours (see [Languages](#languages)).
- A redirect after submitting takes the whole page along, not just the frame.
- Only form pages can be embedded. Sign-in, the builder, My Forms and settings refuse
  to load inside another site (see `deploy/README.md` if you serve the client with
  your own web server).

### Languages

The interface is available in **English** and **বাংলা (Bangla)**. Two settings exist,
and they are independent:

- **Your language** (the app). The language button next to the theme switch changes
  the builder, My Forms, the dialogs and settings. The first time, it follows your
  browser's language and falls back to English; your choice is remembered in the
  browser.
- **Form language** (what respondents see). _My Forms_ → row menu → **Limits &
  protection** → "Form language": **Auto** (the language of the respondent's browser,
  English when it is not one we have), **English** or **বাংলা**. It sets the texts the
  form page adds on its own: Submit, Next and Back, "Step 2 of 4", "Required", the
  messages about missing answers and uploads, and the default closed and thank-you
  texts. In Bangla, numbers in those texts use Bangla digits ("ধাপ ২ / ৪").
- **Your own words are never translated**: the form name, questions, options, step
  titles, and your own closed and thank-you messages are shown as you wrote them.
- An embedded form can be given a language by the page that embeds it:
  `/forms/<id>?embed=1&lang=bn`. This wins over the form's setting, and is ignored
  outside embed mode.
- A form page downloads the texts of one language only, and none of the app's.
- Still in English everywhere: the ready-made templates, the CSV export, emails and
  webhooks, and most error messages that come from the server while you manage your
  forms.

Want another language? See [Adding a language](./CONTRIBUTING.md#adding-a-language).

### Response notifications

Each form has a **Notifications** entry in its row menu on _My Forms_:

- **Email.** Sends the form owner (their account email) the answers of every new
  response. It needs SMTP on the server: set `SMTP_HOST` and `SMTP_FROM` (plus
  `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` as your provider requires) in
  `server/.env`, or in the root `.env` for Docker. Without them the switch is shown
  disabled. The link in the email uses `CLIENT_URL`. At most 30 emails per form per
  hour are sent.
- **Webhook.** The server sends a `POST` with a JSON body to your URL for every new
  response:

  ```json
  {
    "event": "response.created",
    "formId": "665f…",
    "formName": "Contact us",
    "responseId": "6660…",
    "submittedAt": "2026-12-29T10:15:00.000Z",
    "answers": [
      { "question": "Your name", "type": "single-line", "answer": "Ada" }
    ]
  }
  ```

  `question` is plain text; `answer` is the stored value (a string, boolean, array or
  object depending on the element; rich-text answers are HTML, so sanitise them before
  rendering). The "Send test" button sends the same shape with `"event": "webhook.test"`.

  Every request carries `X-EQF-Signature: sha256=<hex>`, the HMAC-SHA256 of the raw
  request body with the form's signing secret (shown in the dialog, and replaceable
  there). Verify it before trusting a request:

  ```js
  const crypto = require('crypto');

  // rawBody: the exact bytes received, before any JSON parsing
  function isFromEasyQuickForm(rawBody, signatureHeader, secret) {
    const expected =
      'sha256=' +
      crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader || '');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  ```

  Deliveries time out after 5 seconds, are retried once after a network error or a
  5xx answer, and never follow redirects. The URL must be `http(s)` and resolve to a
  public address: loopback, private, link-local and similar addresses are refused, both
  when you save the URL and each time a request is sent.

Notifications are sent after the respondent has their answer, so a slow or failing
mail server or webhook never affects a submission. Failures are written to the server log.

### Testing

```bash
pnpm -F @form-builder/server test   # API/auth integration tests (Vitest + Supertest)
pnpm -F @form-builder/client test   # component tests (Vitest + Testing Library)
```

### API documentation

Interactive Swagger UI is served by the API at **`/api/docs`** (e.g.
`http://localhost:8000/api/docs`).

### Scripts

Run from the repo root:

| Command        | Description                               |
| -------------- | ----------------------------------------- |
| `pnpm dev`     | Start the client and server in watch mode |
| `pnpm build`   | Build all workspace packages              |
| `pnpm preview` | Preview the production builds             |

## Deploying

The live instance at **https://eqf.sahinur.dev** is self-hosted with Docker Compose
on one server, behind nginx with Let's Encrypt HTTPS. Deploys are automatic:

1. Every push and pull request runs **CI** (GitHub Actions: formatting, type-check,
   server and client tests, lint, build).
2. A timer on the server notices a new commit on `main`, waits until CI has passed on
   it, then rebuilds and restarts the containers.
3. If the new version does not answer its health check, the server goes back to the
   previous commit on its own.

So a merged pull request is live a few minutes after its CI turns green, and a red
build never reaches users.

Want to run your own instance? Everything you need (production Compose overrides,
nginx site, deploy script and systemd timer) is in [`deploy/`](./deploy/README.md).

## API reference

Base path: `/api/v1`

<details>
<summary><b>Auth</b></summary>

| Method | Endpoint        |
| ------ | --------------- |
| POST   | `/auth/google`  |
| GET    | `/auth/refresh` |
| GET    | `/auth/logout`  |

Sign-in is Google-only: the former email/password endpoints (`/auth/signup`, `/auth/login`,
`/auth/forgot-password`, `/auth/reset-password/:token`, `/user/change-password`) return
`410 Gone`.

</details>

<details>
<summary><b>User</b></summary>

| Method | Endpoint               |
| ------ | ---------------------- |
| GET    | `/user/profile`        |
| PATCH  | `/user/profile`        |
| DELETE | `/user/delete-account` |

</details>

<details>
<summary><b>Forms</b></summary>

| Method | Endpoint                                           |
| ------ | -------------------------------------------------- |
| GET    | `/forms?page=0&pageSize=10&sort=-name&search=form` |
| GET    | `/forms/:id`                                       |
| POST   | `/forms`                                           |
| PATCH  | `/forms/:id`                                       |
| PATCH  | `/forms/bulk-delete`                               |
| DELETE | `/forms/:id`                                       |

</details>

<details>
<summary><b>Form responses</b></summary>

| Method | Endpoint                                     |
| ------ | -------------------------------------------- |
| GET    | `/forms/:id/responses`                       |
| GET    | `/forms/:id/responses?page=0&pageSize=20`    |
| GET    | `/forms/:id/responses/summary?tz=Asia/Dhaka` |
| POST   | `/forms/:id/responses`                       |

</details>

## Roadmap

Ideas we'd love help with (see the
[good first issues](https://github.com/SahinurDEV/easy-quick-form/labels/good%20first%20issue)):

- [ ] Export responses to CSV
- [ ] Dark mode
- [ ] Form templates (contact, feedback, event registration, quiz)
- [x] Conditional logic (show a field based on a previous answer)
- [ ] Email/webhook notifications on new responses
- [x] Response analytics charts
- [x] Embeddable forms (`<iframe>` / script snippet)
- [x] i18n (English and Bangla; [more languages welcome](./CONTRIBUTING.md#adding-a-language))

Have another idea? [Open a feature request](https://github.com/SahinurDEV/easy-quick-form/issues/new/choose).

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) for the
development workflow and guidelines, and our [Code of Conduct](./CODE_OF_CONDUCT.md).

### Contributors

<a href="https://github.com/SahinurDEV/easy-quick-form/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=SahinurDEV/easy-quick-form" alt="Contributors" />
</a>

## Star history

<a href="https://star-history.com/#SahinurDEV/easy-quick-form&Date">
  <img src="https://api.star-history.com/svg?repos=SahinurDEV/easy-quick-form&type=Date" alt="Star history chart" width="600" />
</a>

## Security

Found a vulnerability? Please see [SECURITY.md](./SECURITY.md) for how to report it
responsibly.

## License

Distributed under the [MIT License](./LICENSE).
