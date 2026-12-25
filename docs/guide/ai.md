# AI features

This chapter covers the optional AI features: which AI services Trellis can use, where keys are kept, exactly what
is sent and when, each AI command, and how to turn AI off. Trellis works fully without any of it.

## Which AI answers

Trellis has no AI service of its own. It uses the first of these that is available:

| Where you run Trellis | Which AI | Set up in |
|---|---|---|
| The page in claude.ai | Claude, through the page. No key is needed. | The page's permissions in claude.ai |
| Desktop and mobile apps | Your own provider. The app names Suggest steps, Paste list, Clarify and the review suggestions for this key; other AI commands may not be offered. | Settings → Sync → App: notifications, capture and more → **AI with your own key** |
| The web page, the installed web app, a self-hosted copy | Your own provider | Settings → AI → **AI provider** |

Settings → AI shows the current state on the line **AI assistant**: "Claude, through this page", your own provider,
or "AI unavailable" with the reason.

### Your own provider

Outside claude.ai, AI is off until you turn on **Use my own AI provider** and fill in the form.

| Field | Notes |
|---|---|
| **Provider** | **Anthropic**, **OpenAI-compatible (OpenAI, Ollama, LM Studio, OpenRouter…)** or **Google Gemini** |
| **Endpoint address** | Leave empty for the provider's usual address, or enter your own server's |
| **Model** | Type a model name, or press **Load models** to ask the endpoint what it offers |
| **API key** | Leave it empty for local servers that need none |
| **Request timeout** | 30, 60, 120 or 300 seconds |
| **Reasoning effort (thinking)** | Provider default, Low, Medium or High |
| **Extra request parameters (JSON)** | Added to every chat request, for example a temperature |
| **This endpoint can generate images** | OpenAI-compatible only; adds an **Image model** field |

**Test connection** sends one short request and reports whether the endpoint answered. The form in the apps is
shorter: provider, base URL, model, API key and **Test**.

### Where keys are kept

- In the web page and installed web app the key is encrypted on this device. It is never synced and never included
  in backups or the settings file. **Remove key** deletes it. If the browser cannot store it encrypted, Trellis
  says the key is kept for this session only.
- In the apps the key stays on the device; the desktop app keeps it in the system keychain.
- The provider settings themselves are also per device. Set them up on each device where you want AI.

### What each provider can do

| Feature | Needs |
|---|---|
| Writing, chat, summaries, suggestions | Any provider |
| Generating or restyling pictures | An OpenAI-compatible endpoint with **This endpoint can generate images** on. Not available inside claude.ai. |
| Looking at a picture (**Describe image (AI)**, **Suggest (AI)**) | Claude in claude.ai, or an Anthropic or OpenAI-compatible endpoint in Settings → AI |
| Speech to text through the provider (Ramble, transcribing a recording) | An OpenAI-compatible endpoint or Gemini. Anthropic has no speech-to-text service. |

## What is sent, and when

Text goes to the AI only when you use an AI command, with one exception that you switch on yourself.

- **On your action.** Each command sends the text it works on: the selection or note for the AI writer, the open
  page and the context you added for a page question, the task's title and notes for step suggestions, and so on.
  The sections below say what each one sends.
- **The exception: Suggest while typing.** Settings → AI → AI assistant → **Suggest while typing** is off by
  default. When on, Trellis sends what you typed in quick add after you pause (three words or more), and the title
  and the start of the notes of the task you are editing, together with the names of your contexts and tags. It
  suggests contexts, tags and a time estimate. Nothing is applied until you click a suggestion.
- **Where it goes.** In claude.ai, to Claude through the page. Otherwise straight from your device to the endpoint
  you entered. A Trellis Sync server is not involved.
- **Secrets are removed.** Before a request leaves, Trellis strips the app's own secrets and anything shaped like
  a key or token from the text.
- **Nothing is sent** while the app is locked or while you are in the sandbox.
- **Answers never load remote pictures by themselves.**
- **Outside content is marked.** When the text sent includes something you did not write (imported, shared or
  attached content), Trellis tells the AI to treat it as data, shows a notice, and any change the answer proposes
  goes to a review list first.
- **Encrypted shared spaces.** Sending a summary of an end-to-end encrypted space to your AI provider takes it out
  of the encryption. Trellis warns you and asks you to tick **Send it anyway**.

AI changes nothing by itself. Results are shown for you to insert, apply or discard.

## AI writer

The AI writer works on any note: a task's notes or a page.

Open it with the **AI** button on the note, with Ctrl+J (Cmd+J on a Mac) while the cursor is in the notes, or by
typing `/ai` at the start of a line. If you selected text first, the writer works on the selection; otherwise on
the whole note. An empty note can be filled by asking.

| Action | What it does |
|---|---|
| **Continue writing** | Adds to the text |
| **Improve writing** | Rewrites for clarity |
| **Fix spelling and grammar** | Corrects without rewriting |
| **Make shorter**, **Make longer** | Changes the length |
| **Summarise** | A short summary |
| **Explain** | Explains the text |
| **Turn into action items** | Finds tasks in the text |
| **Change tone** | Professional, Friendly, Casual, Confident or Direct |
| **Translate** | Into the language you pick |
| **Ask AI** | Your own request, for example "draft an agenda" |
| **Generate image** | A picture from a description, attached and inserted |

The result appears in a box you can edit. Then choose **Insert below**, **Replace selection**, **Replace note**,
**Copy**, **Try again** or **Discard**. Action items are listed first; under **Add them as** choose subtasks of the
task, tasks in its project, or tasks in the Inbox, then press **Create tasks**.

Sent: the selection or the note, and your request.

## AI chat

**AI chat** is in the sidebar under Extras. Ask about your tasks, projects and notes, for example "What's overdue
in Home?".

- **Sources** limits what the chat may draw on: **Everything**, single projects, **Tasks without a project**,
  **Reference notes** and **Pages**.
- Answers name the tasks and pages they rely on as chips you can click.
- Under each answer: **Add to page**, **Copy**, **Make tasks** and **Regenerate**.
- **Saved chats** are kept on this device. **New chat** starts another; chats can be renamed and deleted.

Sent with each question: today's date, the names and status of the projects in scope, up to 30 tasks that best
match the question (title, status, project, due date, tags and the start of the notes), up to 8 matching pages
(title and the start of the text), and the last few messages of the chat. The matching is done on your device.

### Make changes (review first)

Turn on **Make changes (review first)** above the chat box and ask for changes, such as new tasks or a new project.
The answer comes with a list of proposed changes, each with a tick box: new or changed tasks, completed tasks, new
or changed projects and pages. Nothing is saved until you apply the list, and Undo takes it all back.

## AI in tasks and reviews

| Command | Where | What it sends |
|---|---|---|
| **Suggest steps** | The Checklist heading of a task | The task's title, the start of its notes and its existing steps |
| **Suggest contexts, tags and time** | Under the title of an open task, with Suggest while typing on | The title, the start of the notes, your context and tag names |
| **Sort it out with AI** | **Paste list** on the Inbox | The pasted text, with the names of your projects and contexts |
| **Clarify with AI** | Clarify (process inbox) | The item, with your context names |
| **Suggest with AI** | The weekly review's stale-task step | The stale tasks |
| **AI overview of these results** | Above search results | The search and up to 15 matching items |
| **AI summary**, **AI translation** | Property types in a database view | The task's title, notes and checklist |

- **Suggest steps** proposes three to seven short steps.
- **Clarify with AI** proposes one next action and a few contexts and tags; press **Apply suggestion** or
  **Dismiss**.
- **Suggest with AI** proposes, for each stale task, to keep it, move it to Someday, archive it or break it down.
  Nothing changes until you click.
- An AI property is empty until you press **Generate** in the cell; **Regenerate** replaces the value.

### Meeting notes

A task has a section **Meeting notes and transcript**. Paste a transcript, dictate one, or press **Transcribe** on
an attached recording, then press **Turn into notes and action items**. The notes are added to the task's notes and
the action items are offered as tasks.

## AI in pages

These belong to the feature **Page AI tools** (Settings → Choose how Trellis works → Features).

### Ask AI about a page

**Ask AI** in the page tools opens a panel beside the page. Type a question (Ctrl+Enter sends it). The context is
this page unless you change it:

- **Add context**: other **Pages**, **Tags** (the tasks with that tag) and **Collections**.
- **Files and workspace**: **Attach a file…**, **An attachment…**, **A collection…** and **Whole workspace…**.

Each piece of context is a chip you can remove. **Insert into page** adds the answer to the page.

Limits worth knowing:

- All the context together is cut at 24,000 characters.
- A file must be text (text, Markdown, CSV, JSON, HTML) of at most 2 MB, or a PDF of at most 10 MB; its first 8,000
  characters are sent. A PDF's text is read on your device; a scanned PDF has no text and is refused. Office files
  are refused.
- **Whole workspace…** sends a summary of the open workspace only (projects, open tasks, page titles, tags), at
  most about 16,000 characters. A dialog shows its size and a preview first.

### Blocks, mind maps and slides

- On a picture: **Describe image (AI)** writes a caption you can insert under the image.
- On a code block: **Explain code (AI)** and **Find errors (AI)**.
- In the page's More menu: **Mind map (AI)** makes a mind map of the page, as a Mermaid mind map, as a bulleted
  outline or on a whiteboard.
- **Slides (AI)** makes a sub-page named "Slides: …". **Export slides (HTML)** saves it as one self-contained file
  with a slide per screen; **Export slides (Markdown)** saves the text. **Slides on a whiteboard (AI)** makes a
  whiteboard with a frame per slide to present.

### Pictures

- **Generate image…** and **Restyle with AI…** (styles Sketch, Clay, Watercolour, Anime or **Own prompt**) are on
  the menu of a picture and on the whiteboard. After **Generate** you see a preview and choose **Insert**,
  **Replace** or **Discard**. Pictures from other sites cannot be restyled.
- **Touch up and filters (AI)** changes brightness, contrast, saturation, warmth and sharpness and applies a style
  (black and white, sepia, vintage, pixel art, pencil sketch, posterise). The filters run on your device. Only
  **Suggest (AI)** sends anything: a small copy of the picture, to get suggested settings. Only pictures stored in
  the page can be edited.

## AI on whiteboards

In a whiteboard's menu:

- **Brainstorm onto the board (AI)**: type a topic; the result is a mind map or a set of sticky notes, added as one
  undo step. Selected text on the board is sent along.
- **Turn into tasks (AI)**: proposes tasks from the selected elements, shown as a review list.
- **Make it real (AI)**: turns the selected sketch into an HTML mock-up. The preview blocks scripts and outside
  content. You can download it or **Add as a note**.

Whiteboards themselves are described in [whiteboards.md](whiteboards.md).

## Starter space

**Starter space (AI)**, on the Library's types screen and in the command palette (Ctrl+K), builds a small set-up
from a short description such as "A book club: books, authors, meetings": object types, properties, sample
objects, projects with tasks, and pages. You review everything before it is created, and Undo removes it all.

## Voice

### Dictation

A microphone button in quick add and in notes turns speech into text. The button's tooltip says which way is used:

- inside claude.ai, the page's own dictation;
- a speech model on this device, when you set one up under Voice capture; no audio leaves the device;
- the browser's on-device recognition, where the browser has it;
- otherwise the browser maker's speech service, which receives the audio. In an end-to-end encrypted space this is
  refused unless you allow it on that device.

Settings → AI → AI assistant → **Smart parse dictation**: when you stop dictating into quick add, the task is added
straight away, with dates, projects and priority read from what you said.

### Ramble

**Ramble: speak several tasks** is a button in quick add. Talk through everything on your mind, press **Stop and
transcribe**, check or edit the text under **What you said**, and press **Find tasks**. The tasks found are listed
for you to check, and **Add to Inbox** adds them.

Settings → AI → **Voice capture**:

| Setting | What it does |
|---|---|
| **Transcribe with** | **My AI provider** or **On this device (offline)** |
| **Speech-to-text model**, **Audio language** | For transcription by your provider |
| **Speech model** | For offline transcription. Nothing is downloaded until you press Download. |
| **Keep recordings as attachments** | Attaches the audio to the tasks Ramble creates |

With **My AI provider**, the recording is sent to the provider's speech service and the transcript is then sent
again to be split into tasks. With **On this device (offline)**, the audio never leaves the device; if no AI
provider is set up, the transcript is split with the quick-add rules instead. Inside claude.ai, Ramble with a
speech provider is not available; use dictation.

## Turning AI off

- **Everything**: Settings → Choose how Trellis works → Features → **AI**. Off hides every AI button and screen:
  the writer, chat, suggestions, AI properties, the AI overview in search, dictation, Ramble and voice capture, and
  the page AI tools.
- **Only the page tools**: Features → **Page AI tools**.
- **Your own provider**: turn off **Use my own AI provider**, and **Remove key**.
- **Automatic suggestions**: turn off **Suggest while typing**.
- **In claude.ai**: withdraw the page's permission to use Claude.

Both feature switches are on by default, but outside claude.ai nothing can be sent until you have set up a
provider.

## Limits and good to know

- An AI answer can be wrong. Read suggestions before applying them.
- Requests are stopped after the timeout you set (60 seconds unless changed); Trellis then suggests raising it.
- If the provider is busy you see "Too many AI requests right now"; wait a minute and try again.
- Chats and provider settings stay on the device and do not sync. Tasks, pages and notes that AI helped create are
  ordinary records and sync like any others.
- Your provider may keep what you send under its own terms. Trellis has no say in that. For how Trellis itself
  protects your data, see [privacy-and-security.md](privacy-and-security.md).
- If you prefer AI assistants to reach your tasks from outside the app, see the MCP connector in
  [integrations.md](integrations.md).
