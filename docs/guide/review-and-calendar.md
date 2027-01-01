# Review and calendar

This chapter covers the routines that keep your lists current and the pages that show your time: processing the Inbox,
the daily and weekly review, meeting agendas, the calendar page and its settings, calendar subscriptions, work hours and
capacity, the focus timer, and the pages that report what you finished. The lists themselves and the Planner are in
[views-and-search.md](views-and-search.md). What one task can hold (dates, repeats, reminders, time tracking) is in
[tasks.md](tasks.md). Two-way sync with Google or Outlook calendars is in [integrations.md](integrations.md).

## Filling the Inbox: Mind sweep and Paste list

Both buttons are in the header of the **Inbox**.

**Mind sweep** helps you empty your head. It shows lists of trigger words by area of life. Write anything they bring to
mind, one item per line. Everything goes to the Inbox, and the closing screen offers to process it.

**Paste list** turns text into tasks.

1. Paste or type the text, or use **Import .txt file**.
2. With no blank lines in the text, each line becomes its own task. If the text has a blank line, it is kept as one
   task. Quick-add syntax works on each line.
3. Check the preview (**Check the tasks to add**), untick what you do not want, and add the rest.

Good to know:

- When an AI provider is set up, Paste list can also split free text into tasks. See [ai.md](ai.md).

## Processing the Inbox (clarify)

**Process inbox** in the Inbox header walks through the Inbox one item at a time. The header shows **Item n of total**.
You can edit the title (quick-add syntax works), see links found in the item and up to three **Similar tasks**, go
**Back**, **Skip for now**, or move the item to the Trash.

In **Guided** mode Trellis asks one question at a time:

| Question | Your choices |
|---|---|
| **Is it actionable?** | Yes, or no: then **What is it?** offers Someday, incubate until a date (**In a month**, **In 3 months** or your own), **File as reference**, or Trash |
| **More than one step?** | **Make it a project**: give the **Project name** and the **Next action**, and add more actions if you like |
| **Will it take less than 2 minutes?** | Do it now and press **Done (2 min)** |
| **Who should do it?** | You, or someone else: the task goes to Waiting For with the person, a **Follow up on** date and a **Waiting note** |
| **Organize the next action** | Project and section, contexts, tags, **Energy**, **Time estimate**, **Due**, or **Start later** |

When the Inbox is empty the screen says **Inbox zero** and how many items you clarified. An incubated item comes back
under **Back to clarify** in the Inbox on its date.

Settings → Focus & review → **Clarify (process inbox)**:

| Setting | What it does |
|---|---|
| **Mode** | **Guided** walks through each question; **Quick** shows one compact screen |
| **Show the 2-minute question** | Leaves the two-minute step in or out |
| **Ask “More than one step?” early** | Asks the project question before the others |
| **Pick contexts and tags** | Shows contexts and tags in the organize step |
| **Offer scheduling (start later, due dates)** | Shows the date choices |
| **Offer Reference** | Shows **File as reference** |

Good to know:

- An **AI suggestion** appears on each item only when an AI provider is set up. Nothing changes until you accept it.
- Settings → Choose how Trellis works → **When a project runs out of next actions** decides whether Trellis asks for
  the next action, shows a notice, or does nothing when you finish a project's last next action.

## The Review page

Open **Review** in the sidebar (Organize). The page has two cards, **Daily review** and **Weekly review**, each with
when it was last done and a **Start** or **Continue** button. The weekly card shows **Due** when seven days have passed
without one, and the sidebar entry shows **due** as well.

Below the cards, counters show where your system stands: **All tasks**, **Inbox**, **Next Actions**, **Waiting For**,
**Someday / Maybe**, **Projects without a next action** and **Stale**. Each opens its list.

Both reviews run as a wizard: **Step n of total**, a progress bar, **Back**, **Next** and **Finish review**. A step
with nothing in it is skipped with a note. If you leave part-way, **Continue** picks up at the same step. The command
palette also has **Daily Review** and **Weekly Review**.

### Daily review

| Step | What you do |
|---|---|
| **Today** | Look over what is **Due and overdue** and what is **Starting today** |
| **Inbox** | Process new captures |
| **Waiting For** | Check what you are waiting on |
| **Focus** | Pick the tasks for Today's Focus, up to your limit |
| **Complete** | Close the review. **Go to Focus** opens the Focus page |

Turn the Focus step off with Settings → Focus & review → **Include the Focus step in Daily Review**.

### Weekly review

| Step | What you do |
|---|---|
| **Inbox** | **Process inbox** or run a **Mind sweep** |
| **Stale items** | Tasks untouched for 14 days or more: **Keep**, **Someday**, **Archive** or **Break down**. **Quiet projects** can be marked **Still active** or opened |
| **Calendar** | Read back over the **Past 14 days** and ahead over the **Next 14 days** |
| **Waiting For** | **Follow up done → review in 1 week**, or **Got it → Next**. Items not due yet are listed apart |
| **Contexts** (optional) | Check each context's tasks: **Looks good**, move one to another context, to Someday or to the Trash |
| **Projects** | Projects without a next action come first. Type a next action for each, or complete the project |
| **Someday / Maybe** | **Promote**, **Archive** or **Delete** each item |
| **Complete** | A summary of the week: actions completed, projects moved forward, estimated and tracked time, and **Where your system stands** |

The Contexts step appears when **Review contexts in the weekly review** is on (a switch on the Review page).

On the last step you can write a **Reflection** of up to 140 characters. Trellis draws it on a card with the week's
numbers, in the style **Minimal** or **Ripple**, which you can save or share as an image.

Good to know:

- **Suggest with AI** in the Stale items step needs an AI provider. It only suggests; nothing changes until you click.
- Reminders for the reviews are in Settings → Reminders: **Morning briefing**, **Evening review** and **Weekly review
  reminder** with its day and time.
- **Project review** (sidebar → Extras) is a separate page: each project comes back on its own review interval, and
  **Mark reviewed** sets the next date. See [projects.md](projects.md).

## Check-ins and rewards

Both are off until you switch them on in Settings → Focus → **Check-ins and rewards**. Why they work as they do:
[What helps people get things done](../MOTIVATION.md).

**Check-ins** ask one short question now and then, in a card at the top right that you can answer with one press, leave
there, or close. It never takes the keyboard away from what you are typing and never disappears by itself. It asks when:

- all steps of a task are ticked, or a timer has run for a long time;
- a calendar event has just ended, or you have been writing for a while without adding a task;
- you come back after a break, or the day ends: tick what got done and plan the rest for tomorrow (deadlines do not move);
- you keep opening the same task without changing it: decide when and where you will do it, in two short fields;
- the list has not changed for a long time.

Each question can be switched off, there or with **Stop asking this**. Choose up to 3, 6 or 12 a day and the quiet hours.

**Work outside Trellis** (desktop app). Choose e-mails you answer, documents you work on, calls, or all three. After each
one Trellis asks what it was: **an update to a task** (the best match is offered by name, or search for another; its
notes get the date and "answered an e-mail"), **a new task** (you name it), **a two-minute task, done** (recorded as done), or
**not a task**. What Trellis saw stays on your computer and is forgotten as soon as you answer. The questions
wait until you come back to Trellis; **Tell me right away** adds a notification. The first time, your system asks whether
Trellis may read window titles for the kinds you chose. On a Mac it also needs Privacy & Security → Screen Recording, where
macOS keeps window titles. On Linux with Wayland most windows cannot be seen. In a browser, Gmail shows only which
e-mail is open, so there Trellis asks about e-mails you spent time on, answered or not.

**Rewards.** Finished tasks grow a garden (sidebar → **Garden**), and now and then something new turns up, or a hidden
reward with a few words on what you did well. Add small treats of your own, such as a walk, and a surprise may
bring one. A task counts once: unticking takes its points back, and a task ticked right after it was made does not count.

## Coach

The Coach page (sidebar → Extras → **Coach**) is an anti-procrastination and prioritisation tool. A to-do list is only
useful if the things on it get done, and a list that is too long becomes a weight that stops progress. The coach helps
you start, helps you choose, and helps you keep the list short enough to believe in. It works from the tasks on your
device: it sends nothing anywhere and needs no AI provider.

**Coaching mode is off until you switch it on**, with the switch at the top of the Coach page, and you can switch it off
again at any time, there or with **Turn off** on the coach's card on the Focus page. Off, nothing is suggested anywhere;
the page only shows the switch and the methods to read. The switch is kept per device.

With Coaching mode on, the page shows:

- **Do this now.** One task instead of a list, with the reason it was picked (overdue, due soon, marked important, high
  priority, put off several times, in Today's Focus). **Start for 5 minutes** opens the Focus page with a five-minute
  timer on that task: starting is the hard part, and stopping after five minutes is fine. **Something else** shows
  another task. **I'm stuck on this** opens Unstick a task. The same card sits at the top of the Focus page.
- **One suggestion** about your list, with the numbers behind it, for example "12 items are waiting in your Inbox"
  (its button starts **Process inbox**, described above).
  **Not now** hides it for a week. The coach never counts missed days or broken streaks.
- **How is your energy right now?** Answer Low, OK or High under the task. Low: the coach offers something small.
  High: it offers the task you keep putting off. The answer lasts for the day; press it again to take it back.
- **Nudges at the right moment**, one at a time, each with **Later**: a break after fifty minutes of focus in one
  stretch; at night, a reminder that sleep will do more than one more task; in the evening, **Close the day**; a
  plan that slipped yesterday, said without blame ("every plan slips"); progress on today's plan; a fresh start on a
  Monday or the first of a month. Untick **Nudges about energy, breaks and winding down** under the switch to turn
  the bodily ones off.
- **Guided sessions**, in three groups: Get started, Choose what matters, Keep going.
  - **Decide on neglected tasks.** A task you have not touched for a month is asked five questions, one after the
    other: Is this still needed? What happens if you never do it? By when does it need to be done? Are you the right
    person to do it? What is the very next action? The answers decide what happens. Not needed, or nothing happens
    without it: archive it. Someone else should do it: **hand it off** (the same thing as delegating). The whole
    task becomes theirs: the coach adds a task for you to tell them, and the task itself leaves your lists. Yours,
    but you cannot act until someone gives you input or information: **Waiting For**, with their name and what you
    are waiting for; the task stays yours. Yours and ready: the date is set and the next action goes to the top of its
    checklist. **Someday is only offered when the answers allow it** (you want it, it has no deadline and nothing
    depends on it); there is no button that moves old tasks away in bulk, because that only feels like progress.
    A task you decided on is not asked about again for a month.
  - **Picture it, then plan.** Three short answers for a task you want done but keep not doing: the best thing about
    having done it, what in you is most likely to get in the way, and what you will do when that happens. The
    answers go into the task's notes. This is the best-studied technique on the page.
  - **One-minute reset.** Six slow breaths (in for four, out for six), then stand up and move. Use it before
    something you dread or after a long stretch. Skip the breathing if it feels uncomfortable.
  - **Sharpen vague tasks.** A task called "Website" cannot be started. The coach shows one-word titles (and, in
    English, two-word titles that do not begin with an action) one at a time and asks what exactly you will do. Rename
    it, or say it is clear enough to you and it is not asked about again. Inbox items are left to Process inbox.
  - **Finish what is started.** Lists tasks that are started and not finished: some checklist steps ticked, or focus
    time in the last two weeks. You set how many may be in progress at once (three unless you change it). At that
    number, **Do this now** offers a started task before anything new, and says so.
  - **Set follow-up dates.** Goes through Waiting For tasks that have no follow-up date and asks when you will check:
    in three days, a week, two weeks, a date of your choice, or "No follow-up needed".
  - **Review Someday.** Shows Someday tasks nobody has touched for three months, one at a time: keep it, make it
    active, or let it go. A task you keep is not shown again for three months.
  - **Close the day.** Shows what you finished today, lets you move what is still open to tomorrow or off the plan,
    and asks what tomorrow starts with.
  - **Unstick a task.** Choose what is in the way (too big, unclear, dread, boring, no energy, distraction, fear that
    it won't be good enough, waiting for someone, may not need doing). The coach then asks for a first step of five minutes or less, which goes to the top of the task's checklist,
    and optionally a plan of the form "If … then I will …", which is added to the task's notes. A task that is waiting
    for someone moves to Waiting For; one that may not need doing can move to Someday or the archive. Every move has Undo.
  - **Build a habit.** Name the habit, its two-minute version and something you already do every day. The coach saves
    "After I …, I will …" as a habit on the [Habits](tasks.md) page, with an optional reminder and an optional treat
    to pair it with. Streak counting is off
    unless you tick it: a missed day does not undo a habit.
  - **Plan the day.** Pick a shape (1 big, 3 medium and 5 small tasks; six in order of importance; or the one task you
    least want to do and two more), adjust the proposal, and **Make this today's plan**. The line under the list adds up
    the estimates and warns when they exceed the hours you set for a day. Once five finished tasks have both an estimate
    and tracked time, the sum is corrected by how long your tasks really took.
  - **Hand to AI.** Sorts your ready tasks into those an AI assistant could draft for you to check (writing,
    summarising, research, lists), those it can only prepare (the agenda for a meeting you will hold) and those that
    need you (calls, errands, signatures, decisions). It is a guess from the English words of each title. **Copy a
    prompt** puts a prompt built from the task and its notes on your clipboard; nothing is sent until you paste it
    somewhere. Tasks that look private (contracts, salaries, health) carry a reminder to leave details out.
  - **Sort by importance.** A few tasks at a time, the coach asks whether the task would matter in a month and shows
    what its date says about urgency. The answers set the tags `important` and `urgent`, which the Eisenhower board
    under Boards reads, and each quadrant offers its next step: do it, give it a day, hand it on, or let it go.
  - **The vital few.** Pick at most a fifth of a list, the tasks that would make the rest easier, and mark them
    important.
  - **Quick wins.** Every task with an estimate of five minutes or less.
- **What your history says:** how long tasks took against their estimates, the hours in which you finish most, and
  which projects your finished work went to.
- **The methods** (if-then plans, picture it then plan, the five-minute start, tiny habits, short breaks, slow
  breathing, going easy on yourself after a slip, pairing a chore with a treat, fresh starts, closing the day, the
  Eisenhower matrix, Pareto, Eat the frog, 1-3-5, six in order, timeboxing, Pomodoro, the two-minute rule, the weekly
  review), each with when it fits and when it backfires. Each carries a label: well studied, some evidence, or tradition. Most productivity methods are
  tradition; the page says so. A three-question quiz suggests three to try.

The coach is not medical advice. If low energy, low mood or trouble getting started lasts for weeks, talk to a doctor.

The Coach page is in English in every language for now.

### Your limits

**Your limits** on the Coach page holds three settings. They are reminders, and nothing is ever blocked.

- **Open tasks at most.** Leave it empty for no limit. Over the limit, the coach says by how many and offers
  **Decide on neglected tasks**; adding a task while over it shows a short "one in, one out" reminder.
- **Tasks in progress at most.** Three unless you change it; 0 turns it off.
- **Plan only 70% of the day.** On unless you turn it off. **Plan the day** then counts 70% of your hours and leaves
  the rest free for interruptions and things that take longer than planned.

### What works for you

The coach records, on this device only, when you use **Start for 5 minutes**, an if-then plan, **Picture it, then
plan**, a named next action, or the day plan, and on which task. **What your history says** then shows:

- how many tasks you added and finished in the last seven days, and so whether the list is growing or shrinking;
- how many tasks are open and how old the oldest is;
- what share of the tasks you put on a day plan were done within a day;
- for each technique you have used at least five times, how often the task was then finished within three days.

These are counts from your own list, not proof that a technique caused anything. They are there so you can keep what
helps you and drop what does not.

## Agendas

An agenda collects what you want to raise with a person or at a meeting until you next meet. Open **Agendas** in the
sidebar (Extras).

There are three kinds: **Person (1:1)**, **Recurring meeting** and **One-off meeting**. A person and a recurring meeting
keep one standing agenda; a one-off meeting gets its own.

1. Press **New agenda**, choose the kind, give the person or meeting name and pick a **Template**. The built-in
   templates are **1:1**, **Team sync**, **Board meeting**, **Project review** and **Simple list**.
2. Collect items in any of these ways:
   - Type a talking point on the agenda page (**Add a talking point…**) under the section it belongs to.
   - In quick add, write the task with the person's or meeting's context, for example `Ask about the budget @Robin`.
     The task shows on that agenda while it keeps the context.
   - Use **Add to agenda…** in a task's menu to put any task on an agenda.
3. Set the **Next session** date and how it **Repeats** (**Not set**, **Weekly**, **Every 2 weeks**, **Every 4
   weeks**).
4. In the meeting, tick items as discussed. Each item's options hold an **Outcome** note, its **Section**, **Standing
   item: stays after each meeting**, **Make it a task**, **Make it a waiting-for** and **Remove**.
5. Press **Finish meeting**. A dated record of every item is kept under **Past sessions**, and the items not discussed
   roll over to the next session. You can choose to complete the discussed tasks that were captured with the context.

More on the page:

- **Templates** opens **Agenda templates**: your own and the built-in ones. Write one section per line, and start a
  line with `- ` for a standing item of the section above. **Save as template** on an agenda keeps its sections and
  standing items.
- **Captured, no agenda yet** on the Agendas page lists people who have tasks captured for them and no agenda, with
  **Start a 1:1 agenda**.
- **Minutes and actions** on an agenda takes a pasted transcript, a transcript file or a recording of the meeting.
  **Draft minutes** sends the agenda and the transcript to your AI provider and shows a summary, outcomes, new topics
  and actions to review. Nothing changes until you press **Apply**.

Good to know:

- Draft minutes needs an AI provider, and transcribing audio needs speech to text (Settings → AI → Voice capture). See
  [ai.md](ai.md).
- **Make it a waiting-for** needs the person to be on the People page.
- **Share…** appears when publishing is available. See [sharing.md](sharing.md).

## The calendar page

Open **Calendar** in the sidebar (Organize). It shows deadlines, start dates, planned days, time blocks, future repeats
and events from your subscribed calendars.

| Mode | What it shows |
|---|---|
| **Month** | A grid of weeks. Click a day to list its items below the grid |
| **Week** | A time grid. **Days** sets how many days show, from 2 to 7 |
| **Day** | One day on the time grid |
| **Schedule** | The next 60 days as a list, with gaps marked when nothing is scheduled |
| **Year** | Twelve small months shaded by how much is on each day. Click a day to open it in Day mode |

The arrows move by one period and **Today** comes back. The address keeps the mode and the date, so you can bookmark a
view.

| Toggle | What it does |
|---|---|
| **Completed** | Shows finished tasks on the day they were done |
| **Starts** | Shows start dates |
| **Flow my day** | In Week and Day: lays out today's unscheduled tasks in your free time |
| **Plan** | Opens the **Plan next actions** panel for the selected day |
| **Calendars** | A chip for each subscribed calendar, to show or hide it (when you have two or more) |

A task typed into the add box on this page gets the selected day as its due date.

### Time blocking

A task with a start time, or a planned time and an estimate, shows as a block on the time grid. Its length is the
task's estimate (30 minutes without one, 15 at the least).

| To | With the mouse | With the keyboard |
|---|---|---|
| Move a block | Drag it; it snaps to 5 minutes | `Alt+↑` / `Alt+↓` move 15 minutes, `Alt+←` / `Alt+→` move a day |
| Change its length | Drag the bottom edge; the estimate changes | `Alt+Shift+↑` / `Alt+Shift+↓` |
| Move a task in Month mode | Drag its chip to another day; all its dates shift | |
| Move around the month grid | | Arrow keys, `Home` / `End` for the week, `Ctrl+Home` / `Ctrl+End` for the month, `PageUp` / `PageDown` for the previous or next month |

**Plan next actions** lists unscheduled actions for the day. **Schedule** puts one in the earliest free slot of the
day, or you can drag it onto a time. A line shows the free time left.

Good to know:

- A block that runs past midnight continues on the next day.
- Future repeats show as faint previews. Turn them off in Settings → Calendar → **Show future occurrences of repeating
  tasks**.
- The first slot **Schedule** tries is set in Settings → Calendar → Scheduling → **Default schedule time**.

## Calendar settings

All of these are in Settings → Calendar.

| Setting | Choices |
|---|---|
| **Week starts on** | Monday, Sunday or Saturday |
| **Week numbers** | **ISO 8601 (weeks start on Monday)**, **By language and region** or **Don't show week numbers**. Shown beside each row of the month view, in the week and day views and in the schedule |
| **Show public holidays** | Marks the holidays of the chosen holiday calendar |
| **Show Chinese lunar dates** | Adds lunar dates, lunar festivals and solar terms |
| **Holiday calendar** | **Automatic** (from your language and region), **None (only my dates)**, or a country |
| **Add a day off** | Your own days off, once or **Every year** |

Holidays also affect repeats: "Every weekday" repeats, and any repeat with **Skip public holidays** on, skip these days
and move to the following workday. See [tasks.md](tasks.md).

## Calendar subscriptions

A subscription shows the events of another calendar in Trellis, read-only. Set them up in Settings → Calendar →
**Calendar subscriptions (iCal URL)**.

1. Give a **Name** and the **iCal URL** (an `.ics` address starting with `https://` or `webcal://`, for example
   `https://example.org/team.ics`) and press **Subscribe**. Or use **Import .ics file** for a one-time copy.
2. Events then show in Calendar, Today, Upcoming, Forecast and the Planner. Their time counts as busy in capacity and
   free time.
3. Per calendar you can **Refresh**, **Remove**, and switch **Show in Today and Upcoming**. You can also choose a
   colour, split a feed into its categories, and tie a calendar to an area.

From an event you can **Make task**: it copies the title, time, location and notes into a new task. A project can
**Link calendar event** to show its next scheduled commitment.

Good to know:

- Subscriptions need a network connection and refresh while Trellis is open, about every half hour.
- Some calendar hosts block requests from a browser. Trellis then fetches the feed through the desktop app or your sync
  server. Without either, download the file and import it.
- Events are read-only. To write tasks to a Google or Outlook calendar, see [integrations.md](integrations.md) and
  [../google-calendar.md](../google-calendar.md).

## Work hours and capacity

Work hours tell Trellis how much of a day is yours to plan. Set them in Settings → Time tracking → **Work hours**.

| Setting | Default |
|---|---|
| **Use work hours for capacity planning** | |
| **Work starts**, **Work ends** | 09:00, 17:00 |
| **Block a lunch break** | |
| **Lunch starts**, **Lunch ends** | 13:00, 14:00 |

Where they are used:

- The calendar's Week and Day modes shade the hours outside work and mark **Lunch**. Each day shows planned hours
  against available hours with a percentage.
- The Planner and the board layout of Today and Upcoming show **Planned**, **Free time** or **Over by** for each day.
- **Flow my day** and the free-time lines count only time inside work hours that no event or timed task takes.

## Focus timer and focus mode

The focus timer is on the **Focus** page: press **Timer**.

| Mode | How it works |
|---|---|
| **Pomodoro** | Work sessions with breaks. 25 minutes of work and 5 of break at first, with a 15-minute long break after every 4 sessions. Presets: 15/3, 25/5, 50/10 and a custom pair |
| **Flowtime** | Counts up with no fixed end. **Stop and log** ends the session; Trellis can suggest a break in proportion to the time worked |
| **Countdown** | Runs down from a number of minutes you set (1 to 600) |

- **Start**, **Pause** / **Resume** and **Reset** control the timer. **Skip to break**, **Finish now** and **Skip
  break** move on early.
- Link the timer to a task with the task selector (**Not linked to a task** at first). Time tracking then runs on that
  task during work sessions, and **Mark task done** finishes it from the timer.
- When a session ends Trellis plays a chime and shows a system notification, if you allowed notifications.
- The timer can be folded to one line and keeps the screen awake where the system supports it.

Around the timer, the Focus page also has:

- **Focus sound**: **Off**, **Ticking clock**, **White noise**, **Brown noise (ambient)** or **Soft rain**, with
  **Volume**, **Play during focus sessions** and **Play now** / **Stop sound**.
- A notes box for the task in focus. What you jot down is saved to the task.

Settings for the timer are in Settings → Time tracking: **Enable the focus timer**, **Link the timer to a task**,
**Alert when a session ends**, the work and break minutes, sessions before a long break, overtime, and the Flowtime
break.

**Focus statistics** (sidebar → Extras → **Focus stats**) shows time spent in focus sessions: **Today**, **Sessions
today**, **Daily average** and **All time**, a chart of **Focus time per day** for the **Last 7 days** or **Last 30
days**, the split **By task**, and **Focus records** where you can add a note to each session.

**Focus mode** hides the sidebar so only the current page shows. Press `Ctrl+\` (`Cmd+\`) to turn it on and off. You
can change the shortcut in Settings; see [settings-and-accessibility.md](settings-and-accessibility.md).

## Reports of what was done

| Page | Where | What it shows |
|---|---|---|
| **Summary** | Sidebar → Smart lists | A text report of the tasks you completed in a period |
| **Progress** | Sidebar → Extras | Done today against your daily goal, goal streak, all-time total, focus time logged, a growth level and a chart of the last 7 days |
| **History** | Sidebar → Extras | Tabs **Done**, **Archived** and **Completed projects** |
| **Worklog**, **Finish day** | Sidebar → Extras | Tracked time by day and the end-of-day wrap-up. See [tasks.md](tasks.md) |

### Summary

1. Choose the **Period**: **Today**, **Yesterday**, **This week**, **Last week**, **This month**, **Last month** or
   **Custom dates**.
2. Choose **Group by**: **List or project**, or **Date completed**.
3. Tick what to include: **Totals**, **Time tracked**, **Notes**, **Still-open tasks due in the period**.
4. **Copy** the text. **Share** and **Download** appear where the device supports them.

### Progress and History

- The daily goal is Settings → Focus & review → **Daily goal** (tasks completed per day). The growth level adds points
  for completed tasks and streak days and takes points off for tasks left overdue for a long time.
- **History → Done** groups finished tasks by **Today**, **Yesterday**, **Previous 7 days** and then by month, up to
  300 tasks. **Archived** tasks can be restored to the Inbox, and **Completed projects** can be reactivated.
- Settings → General → **Logbook** decides when completed items leave their lists: **Immediately**, **Daily (at the end
  of the day)** or **Manually**.

Good to know:

- **Summary** has a switch under Settings → Choose how Trellis works → **Features**. Turning it off also hides the
  Progress charts and the Finish day celebration.
- Time tracking, with **Worklog** and **Finish day**, has its own switch in the same place.
- The app icon badge (Settings → Appearance) can count **Today**, **Today and Inbox**, **Inbox**, **Overdue**,
  **Overdue and due soon**, **Flagged**, or be **Off**. It shows on the installed app where the system supports
  badges.
