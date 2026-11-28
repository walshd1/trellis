/* Template gallery data of js/tasks/template-gallery-categories.js §3 (FULL-TODOIST 147): 40 templates in 11 categories. Loaded on first use
 * (the Templates page or the gallery dialog), not at start-up. Names and descriptions are translated through LX("w10a.g.<id>").
 * [id, category, name, description, sections, tasks: [section, title, due offset in days | null, checklist | null]]
 * A template with due offsets asks for a start day; dates keep their spacing from it.
 * Loads lazily (lazy, loaded by js/tasks/template-gallery-categories.js), not at start-up.
 * Tests: no suite names this file; it is exercised through the pages and suites of the feature it extends.
 */
"use strict";
W10A.setGallery([
    ["meeting", "work", "Meeting agenda and follow-up", "Prepare, run and follow up on a meeting so decisions turn into actions.", ["Before", "During", "After"], [
      [0, "Set the goal of the meeting"], [0, "Draft and share the agenda", null, ["Topics", "Owner per topic", "Time per topic"]], [0, "Send pre-reads"],
      [1, "Take notes and record decisions"], [1, "Agree owners and dates for actions"], [2, "Send the summary"], [2, "Add the actions to the task list"], [2, "Book the next meeting if needed"]]],
    ["kickoff", "work", "Project kickoff", "Agree scope, roles and the first milestones before work starts.", ["Prepare", "Kickoff", "First week"], [
      [0, "Write a one-page project brief", 0], [0, "List stakeholders and their roles", 1], [0, "Draft the timeline and milestones", 2], [1, "Run the kickoff meeting", 4, ["Goals", "Scope and out of scope", "Roles", "Risks", "Next steps"]],
      [1, "Share the notes and the brief", 5], [2, "Set up the project channel and folders", 5], [2, "Schedule regular check-ins", 6], [2, "Confirm the first milestone owners", 7]]],
    ["onboard", "work", "New hire onboarding", "Everything a new teammate needs in the first weeks. Dates count from the day you start preparing.", ["Before day one", "First week", "First month"], [
      [0, "Prepare the laptop and accounts", 0], [0, "Send a welcome email with the first-day plan", 2], [0, "Pick an onboarding buddy", 2],
      [1, "Welcome meeting and team introductions", 5], [1, "Walk through tools and documentation", 6], [1, "Set goals for the first 30 days", 7], [1, "Hand over a small first task", 8],
      [2, "Two-week check-in", 19], [2, "Thirty-day review", 35]]],
    ["okr", "work", "Quarterly goals (OKRs)", "Set objectives and measurable key results, then review them each month.", ["Plan", "Track", "Review"], [
      [0, "Review last quarter's results", 0], [0, "Draft three objectives", 3], [0, "Write key results for each objective", 5, ["Measurable", "Owner", "Target value"]], [0, "Share and agree the goals", 7],
      [1, "Month 1 check-in", 30], [1, "Month 2 check-in", 60], [2, "Score the key results", 88], [2, "Write lessons for next quarter", 90]]],
    ["sprint", "work", "Two-week sprint", "Plan, build, review and look back over a two-week cycle.", ["Planning", "Sprint", "Close"], [
      [0, "Groom the backlog", 0], [0, "Sprint planning meeting", 1], [0, "Set the sprint goal", 1], [1, "Daily stand-up", 2], [1, "Mid-sprint check", 7],
      [2, "Sprint review and demo", 13], [2, "Retrospective", 14, ["What went well", "What to improve", "Actions"]]]],
    ["client", "work", "Client project", "From proposal to final invoice for a piece of client work.", ["Win", "Deliver", "Close"], [
      [0, "Discovery call", 0], [0, "Send the proposal and quote", 3], [0, "Sign the contract", 7], [0, "Send the deposit invoice", 7],
      [1, "First draft", 21], [1, "Client review", 25], [1, "Final version", 32], [2, "Hand over files", 33], [2, "Send the final invoice", 33], [2, "Ask for a testimonial", 40]]],
    ["goals", "personal", "New year goals", "Turn a few big goals for the year into a plan with check-ins.", ["Reflect", "Goals", "Check-ins"], [
      [0, "Write down what went well last year"], [0, "Write down what to leave behind"], [1, "Pick up to three goals"], [1, "Break each goal into first steps"], [1, "Put the first steps on the calendar"],
      [2, "Quarterly check-in: goal progress"], [2, "Adjust goals at mid-year"]]],
    ["habit", "personal", "30-day habit", "Start a new habit and stick with it for a month.", ["Set up", "30 days", "Wrap up"], [
      [0, "Choose one habit and a clear daily target", 0], [0, "Decide the time and place", 0], [0, "Remove obstacles", 1], [1, "Week 1 check-in", 7], [1, "Week 2 check-in", 14], [1, "Week 3 check-in", 21],
      [2, "Day 30: review and decide what's next", 30]]],
    ["job", "personal", "Job search", "Organise applications, interviews and follow-ups.", ["Prepare", "Apply", "Interview"], [
      [0, "Update the CV", null, ["Recent role", "Results with numbers", "Skills"]], [0, "Update the online profile"], [0, "List target companies"], [0, "Ask three people for referrals"],
      [1, "Apply to five roles this week"], [1, "Follow up on applications"], [2, "Prepare stories for common questions"], [2, "Research each company before interviews"], [2, "Send thank-you notes"]]],
    ["gifts", "personal", "Gift planning", "Keep track of gift ideas, budgets and deadlines for the people you buy for.", ["Ideas", "Buy", "Give"], [
      [0, "List the people and a budget for each"], [0, "Collect gift ideas"], [1, "Order gifts that need shipping"], [1, "Buy wrapping and cards"], [2, "Wrap and label the gifts"], [2, "Write the cards"]]],
    ["clean", "home", "Spring cleaning", "A room-by-room deep clean.", ["Kitchen", "Living areas", "Bedrooms and bath", "Outside"], [
      [0, "Clean the oven and fridge"], [0, "Clear out the pantry"], [1, "Wash windows and curtains"], [1, "Dust shelves and vents"], [1, "Deep clean floors and rugs"],
      [2, "Turn mattresses and wash bedding"], [2, "Sort the wardrobe and donate"], [2, "Descale the shower and taps"], [3, "Sweep the balcony or patio"], [3, "Clean gutters"]]],
    ["maint", "home", "Home maintenance", "Seasonal checks that keep the home in good shape.", ["Spring", "Summer", "Autumn", "Winter"], [
      [0, "Test smoke and CO alarms"], [0, "Service the air conditioning"], [1, "Check the roof and gutters"], [1, "Inspect outdoor wood and paint"], [2, "Bleed radiators and service the boiler"], [2, "Clear leaves from drains"],
      [3, "Check pipes for frost protection"], [3, "Replace filters"]]],
    ["garden", "home", "Garden plan", "Plan, plant and look after a garden through the season.", ["Plan", "Plant", "Care"], [
      [0, "Sketch the beds and what goes where"], [0, "Order seeds and plants"], [0, "Prepare the soil and compost"], [1, "Sow seeds indoors"], [1, "Plant out after the last frost"],
      [2, "Water and weed weekly"], [2, "Feed plants every two weeks"], [2, "Harvest and note what worked"]]],
    ["reno", "home", "Room renovation", "Budget, trades and finishing touches for redoing a room.", ["Plan", "Work", "Finish"], [
      [0, "Set the budget", 0], [0, "Collect ideas and measure the room", 2], [0, "Get three quotes", 10], [0, "Book the trades", 14], [1, "Clear the room", 27], [1, "Building work", 28],
      [1, "Paint and flooring", 35], [2, "Fit furniture and lights", 40], [2, "Snag list and final payment", 42]]],
    ["pack", "travel", "Packing list", "A reusable checklist so nothing is left behind.", ["Documents", "Clothes", "Gear", "Before leaving"], [
      [0, "Passport, ID and tickets"], [0, "Cards, cash and insurance details"], [1, "Clothes for each day", null, ["Tops", "Bottoms", "Underwear and socks", "Sleepwear", "Jacket"]], [1, "Toiletries"],
      [2, "Phone, chargers and adapters"], [2, "Medicine"], [3, "Water the plants and take out the bin"], [3, "Lock windows and doors"]]],
    ["weekend", "travel", "Weekend getaway", "A short trip, planned in a week.", ["Book", "Plan", "Go"], [
      [0, "Pick the destination", 0], [0, "Book transport", 1], [0, "Book a place to stay", 1], [1, "List things to see and eat", 3], [1, "Reserve a restaurant", 4], [2, "Pack a small bag", 6], [2, "Check the weather", 6]]],
    ["biztrip", "travel", "Business trip", "Travel, meetings and expenses for a work trip.", ["Before", "On the trip", "After"], [
      [0, "Confirm the meetings and agenda", 0], [0, "Book flights and hotel", 2], [0, "Prepare the presentation", 7], [1, "Keep receipts", 10], [1, "Write meeting notes each day", 10],
      [2, "Submit the expense report", 14], [2, "Send follow-ups", 14]]],
    ["exam", "study", "Exam preparation", "A study plan that counts down to exam day.", ["Plan", "Study", "Final days"], [
      [0, "List every topic on the syllabus", 0], [0, "Make a weekly study timetable", 1], [1, "Summarise topic notes", 7], [1, "Do past papers under timed conditions", 14], [1, "Review weak topics", 21],
      [2, "Light review and rest", 27], [2, "Pack pens, ID and calculator", 27], [2, "Exam day", 28]]],
    ["paper", "study", "Research paper", "From a research question to a submitted paper.", ["Research", "Write", "Submit"], [
      [0, "Define the research question", 0], [0, "Find and read sources", 7], [0, "Take literature notes", 10], [1, "Outline the paper", 14], [1, "Write the first draft", 28], [1, "Get feedback", 32],
      [1, "Revise", 38], [2, "Check citations and format", 41], [2, "Submit", 42]]],
    ["course", "study", "Online course", "Work through a course module by module.", ["Start", "Modules", "Finish"], [
      [0, "Block weekly study time"], [0, "Set up a notes folder"], [1, "Module 1"], [1, "Module 2"], [1, "Module 3"], [1, "Module 4"], [2, "Final project or exam"], [2, "Write a short summary of what you learned"]]],
    ["lang", "study", "Learn a language", "Daily practice, weekly speaking and monthly progress checks.", ["Daily", "Weekly", "Monthly"], [
      [0, "15 minutes of vocabulary"], [0, "Listen to a podcast or video"], [1, "Speak with a tutor or partner"], [1, "Write a short text and get it corrected"], [2, "Take a level test"], [2, "Read a short book or article"]]],
    ["fitness", "health", "Fitness plan", "A simple four-week plan to build an exercise routine.", ["Set up", "Weeks 1–2", "Weeks 3–4"], [
      [0, "Set a goal and measure the starting point", 0], [0, "Plan three workouts a week", 0], [1, "Week 1 workouts", 7], [1, "Week 2 workouts", 14], [2, "Week 3: increase the load", 21],
      [2, "Week 4 workouts", 28], [2, "Measure progress", 28]]],
    ["meals", "health", "Weekly meal prep", "Plan meals, shop once and cook ahead.", ["Plan", "Shop", "Cook"], [
      [0, "Plan meals for the week"], [0, "Check what's in the fridge and pantry"], [1, "Write the shopping list"], [1, "Do the shopping"], [2, "Batch cook lunches"], [2, "Prepare snacks"], [2, "Label and store portions"]]],
    ["health", "health", "Health check-ups", "Book and keep track of yearly check-ups.", ["Book", "Prepare", "After"], [
      [0, "Book the GP check-up"], [0, "Book the dentist"], [0, "Book the eye test"], [1, "Write down questions and symptoms"], [1, "List current medicines"], [2, "Note results and advice"], [2, "Set reminders for follow-ups"]]],
    ["wedding", "events", "Wedding planning", "The big pieces of a wedding, counting from the day you start planning.", ["Early", "Middle", "Final weeks"], [
      [0, "Set the budget and guest list", 0], [0, "Book the venue", 30], [0, "Book the photographer", 45], [1, "Send save-the-dates", 90], [1, "Choose outfits", 120], [1, "Book catering and music", 120],
      [2, "Send invitations", 240], [2, "Final numbers to the venue", 330], [2, "Seating plan", 335]]],
    ["party", "events", "Birthday party", "Plan a party in three weeks.", ["Plan", "Prepare", "Party day"], [
      [0, "Pick the date and guest list", 0], [0, "Book the place", 2], [0, "Send invitations", 3], [1, "Order the cake", 14], [1, "Buy decorations and drinks", 17], [1, "Plan games or music", 17],
      [2, "Set up the space", 21], [2, "Thank-you messages", 22]]],
    ["conf", "events", "Attend a conference", "Get the most out of a conference trip.", ["Before", "At the event", "After"], [
      [0, "Register and book travel", 0], [0, "Pick the talks to attend", 20], [0, "List people to meet", 21], [1, "Take notes in each talk", 28], [1, "Collect contacts", 28],
      [2, "Follow up with new contacts", 32], [2, "Share a summary with the team", 33]]],
    ["holiday", "events", "Holiday season", "Gifts, food, travel and cards for the end-of-year holidays.", ["Plan", "Prepare", "Celebrate"], [
      [0, "Decide who hosts and who visits", 0], [0, "Set a gift budget", 0], [1, "Send cards", 14], [1, "Order food and plan the menu", 18], [1, "Book travel", 7], [2, "Clean and decorate", 22], [2, "Cook and celebrate", 24]]],
    ["budget", "money", "Monthly budget", "Review spending and set next month's budget.", ["Review", "Plan"], [
      [0, "Download the bank statements"], [0, "Categorise spending"], [0, "Compare with last month's budget"], [1, "Set next month's limits"], [1, "Move money to savings"], [1, "Cancel subscriptions you don't use"]]],
    ["taxes", "money", "Tax return", "Gather documents and file the yearly tax return on time.", ["Gather", "File"], [
      [0, "Collect income statements", 0], [0, "Collect receipts for deductions", 7], [0, "Collect bank and pension statements", 7], [1, "Fill in the return", 21], [1, "Check and submit", 28], [1, "Pay or note the refund", 35]]],
    ["subs", "money", "Subscriptions review", "Find and cut subscriptions you no longer need.", ["Find", "Decide"], [
      [0, "List every subscription from statements"], [0, "Note price and renewal date"], [1, "Cancel the ones you don't use"], [1, "Switch plans where cheaper"], [1, "Set reminders before renewals"]]],
    ["blog", "writing", "Blog post", "From idea to published post and promotion.", ["Draft", "Edit", "Publish"], [
      [0, "Pick the topic and the reader"], [0, "Outline the post"], [0, "Write the first draft"], [1, "Edit for clarity and length"], [1, "Add images and links"], [2, "Write the title and summary"], [2, "Publish"], [2, "Share on social media"]]],
    ["news", "writing", "Newsletter issue", "Plan, write and send one issue of a newsletter.", ["Collect", "Write", "Send"], [
      [0, "Collect links and news", 0], [0, "Pick the main story", 2], [1, "Write the issue", 4], [1, "Proofread", 5], [2, "Send a test email", 6], [2, "Schedule the send", 6], [2, "Check open and click rates", 9]]],
    ["daily", "gtd", "Daily review", "Five minutes at the start or end of the day to stay on top of things.", ["Daily review"], [
      [0, "Process the inbox to zero"], [0, "Check today's calendar"], [0, "Pick the three most important tasks"], [0, "Check the Waiting list for anything due"], [0, "Note anything still on your mind"]]],
    ["monthly", "gtd", "Monthly review", "A higher-level look at goals, projects and areas each month.", ["Look back", "Look ahead"], [
      [0, "Review last month's completed projects"], [0, "Review areas of responsibility"], [0, "Clean up Someday / Maybe"], [1, "Check progress on yearly goals"], [1, "Pick projects to start or pause"], [1, "Plan the big rocks for next month"]]],
    ["sweep", "gtd", "Mind sweep", "Empty your head with a trigger list, then process what comes out.", ["Professional", "Personal", "Process"], [
      [0, "Projects started but not finished"], [0, "Commitments to colleagues"], [0, "Meetings and calls to arrange"], [1, "Home and errands"], [1, "Family and friends"], [1, "Health and money"],
      [2, "Clarify each item: is it actionable?"], [2, "Add next actions and projects"]]],
    ["horizons", "gtd", "Annual review (horizons of focus)", "Review purpose, vision, goals and areas once a year.", ["Purpose and vision", "Goals", "Areas", "Projects"], [
      [0, "Write what matters most to you"], [0, "Describe success three to five years from now"], [1, "Set goals for the next 12 months"], [2, "List areas of responsibility"], [2, "Note the standard for each area"],
      [3, "Check every project supports a goal or area"], [3, "Drop or pause what doesn't"]]],
    ["zklit", "zettel", "Literature notes from a book", "Read a book and turn it into permanent notes in the slip box.", ["Read", "Notes", "Connect"], [
      [0, "Read a chapter and mark key passages"], [1, "Write literature notes in your own words"], [1, "Record the source and page numbers"], [2, "Write permanent notes for ideas worth keeping"], [2, "Link each new note to existing ones"], [2, "Add notes to an index or hub"]]],
    ["zkproc", "zettel", "Slip box processing", "A regular session to turn fleeting notes into permanent ones.", ["Collect", "Process", "Link"], [
      [0, "Gather fleeting notes from the inbox"], [1, "Discard what's no longer useful"], [1, "Rewrite the rest as single-idea notes"], [2, "Link new notes to related notes"], [2, "Check orphan notes"], [2, "Update the hub notes"]]],
    ["zkwrite", "zettel", "From notes to a draft", "Use connected notes to write an article or chapter.", ["Gather", "Structure", "Write"], [
      [0, "Pick a topic with many linked notes"], [0, "Collect the notes on it"], [1, "Arrange notes into an outline"], [1, "Find gaps and write missing notes"], [2, "Write the draft from the outline"], [2, "Add references from the notes"]]],
  ]);
