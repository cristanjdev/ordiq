# ORDIQ In-App Guide

This guide describes the ORDIQ screens as they are in the current release. When an older document describes a screen differently, this guide is the current one.

## Layout of the app

The top bar shows the ORDIQ logo, the term selector, the light/dark theme switch, the notifications bell, the Dean's name and the sign-out button. Every page shows data for the term chosen in the term selector. The last entry of the term selector, "+ Add new semester…", adds the next or an upcoming semester: it is filled in as the semester after the latest one, starts as a Draft, and becomes the selected term once saved. Set it to Active when it becomes the current semester.

The left sidebar has: Dashboard, Faculty, Subjects, Sections, Facilities, Schedules, Rules & Preferences, Reports, AI Assistant and Settings. On phones the sidebar opens from the menu button at the top left.

The AI chat panel opens from the round ORDIQ button at the bottom right of the screen. On very wide screens it docks beside the page; on smaller screens it slides in as a drawer.

## Signing in and signing out

1. Open the sign-in page and enter the Dean username or email and the password.
2. If two-factor authentication is on, enter the 6-digit code from Google Authenticator (or another authenticator app). The first sign-in shows a QR code to scan and a set of single-use recovery codes to keep offline.
3. If two-factor authentication is turned off in Settings, the password alone signs in.

After too many wrong attempts the account locks for a while (by default 5 attempts and 15 minutes; both are set in Settings). Only one Dean account exists; there is no sign-up page.

To sign out, press the sign-out icon at the top right and confirm. ORDIQ also signs the Dean out automatically after a period of inactivity and after the maximum session length (see Settings).

## Settings page

Settings holds the system-wide switches. Every saved change is recorded in the audit log.

- **Sign-in security:** two-factor authentication (Google Authenticator) on or off; failed attempts before the account locks (3 to 10); lock duration (1 to 1,440 minutes). Turning two-factor off keeps the authenticator setup, so turning it back on needs no new QR scan.
- **Session & automatic sign-out:** sign out after inactivity on or off; inactivity limit (5 to 480 minutes, default 30); maximum session length (1 to 72 hours, default 12).
- **AI Assistant:** turn the assistant on or off, and set the monthly AI usage limit (token budget). When it is off, the chat button, the AI Assistant page and the AI menu item are hidden and nothing is sent to the AI service.
- **Server configuration:** read-only status of the web app, the scheduling engine and the AI service.

Changes appear in a save bar at the bottom of the page. Sign-in and session changes need the current password before they can be saved; the password box turns red if Save is pressed without it. "Discard" undoes unsaved edits and "Restore recommended values" resets the switches to the defaults.

## Dashboard

The Dashboard shows four figures for the selected term: Classes Scheduled (out of the total meetings), Conflicts Detected, Faculty Load Balance (out of 100) and Room Utilization (percent). Hovering a figure shows how it is calculated. Below them are tabs for the schedule, faculty data, courses and sections, and rooms and labs.

## Faculty page

The Faculty page lists the engineering faculty with their employment type (Full-Time Permanent, Full-Time Contract, Part-Time or Visiting) and load limits. Opening a faculty member shows three areas:

- **Availability:** days and time windows when the faculty member is available or unavailable, with a reason.
- **Qualifications:** the subjects the faculty member can teach and whether they have taught them before.
- **Preferences:** preferred days, times or rooms, with a weight and a source (faculty survey, set by the Dean, or learned from history).

## Teaching subjects outside the specialization

The Qualifications list of a faculty member, not the Specialization field, decides which subjects the faculty member can be assigned. To let a faculty member teach a subject outside their specialization, add the subject on the Qualifications tab (Faculty page, open the faculty member, Qualifications, Add); the schedule can then give it to them. The Specialization field only describes the faculty member's field.

## Subjects page

The Subjects page is the subject catalog: subject codes, units, lecture and laboratory hours, and the department each subject belongs to (College of Engineering, College of Education or College of Arts and Sciences). It can be filtered by department, program and year level. A subject with laboratory hours can name the laboratory facility it needs (for example Physics Lab); its laboratory is then scheduled only in a facility of that type. "Any laboratory" lets it use any laboratory.

## Sections page

The Sections page has two tabs: Student Sections (section codes and their student counts only; ORDIQ keeps no individual student records) and Course Offerings (which subject is offered to which section this term). Programs and academic terms are managed below them.

## Facilities page

The Facilities page (formerly Rooms & Laboratories) lists the college's rooms by facility type, with capacity and status. The facility types are Lecture Room, Computer Lab, Physics Lab, Civil Laboratory Room, Electrical Laboratory Room, Mechanical Laboratory Room, Refrigeration Mechanical Laboratory Room, IE Laboratory Room, Microprocessor/Computer Laboratory Room, Electronics Laboratory Room and Workshop Lab. A Lecture Room holds lectures and every other type is a laboratory. Rooms whose type has not been set show "Laboratory (type not set)" and can be set with Edit.

## Importing data

Master data can be typed in on each page or imported from the official Excel workbook. An import is checked first (a dry run) and every row or column problem is reported in plain words before anything is saved.

## Schedules page

The Schedules page is the schedule workspace.

- **Generate Optimal Schedule:** creates one optimal schedule for the term: the best schedule ORDIQ finds that satisfies the required rules, following the college's strict order of priority (department rules first, then faculty preferences). It is checked for conflicts against all required scheduling rules. Generating again replaces the draft; older drafts and the college's own imported schedule are kept for reports but no longer shown here. The schedule line shows its version and quality score (0 to 100: how well the scheduling priorities, the soft preferences, are met).
- **Views:** the Spreadsheet Grid (every class meeting in a list) and the Weekly Timetable (day columns or an hourly grid). Both can be filtered by year level, section and weekday, and searched by subject, faculty or room, so the schedule of one year level (1st Year, 2nd Year and so on) or one section can be read on its own.
- **Editing:** a meeting can be moved to another day, time, room or faculty member. Each edit is validated right away and conflicts are shown with the rule explained in plain words. "Undo Edit" reverses the last change.
- **Check Schedule:** runs the validator again on the open schedule.
- **Evaluation:** the evaluation of the open schedule, in two lists. Unsatisfied Constraints: unresolved required-rule conflicts and classes that could not be scheduled, each with its reason. Possible Conflicts of Interest: things that are not rule breaks but deserve a look before accepting: faculty assigned more than their regular load, rooms holding more students than seats, waived rule exceptions, and faculty preferences the schedule could not follow.
- **Waived exceptions:** a waivable rule (HC-04 to HC-16) can be overridden with a written reason. Double booking of a faculty member, room or section (HC-01, HC-02, HC-03) can never be waived.
- **Accept Schedule:** makes the schedule the official one. ORDIQ only accepts a schedule with zero unwaived hard conflicts and zero unscheduled meetings. Accepting archives the previously accepted schedule for the term.
- **Start Schedule Revision:** creates a new draft from the accepted schedule so it can be edited without touching the accepted version.
- **Import / Export:** bring in an existing schedule or export the open one.

## Rules & Preferences page

This page has five tabs:

- **Required Rules (hard constraints):** the fixed scheduling rules (hard constraints) that every schedule must meet. Hard constraints cannot be edited directly; the "Adjust In" column links to the page where each rule's inputs are changed (for example room capacity on Facilities, or faculty availability on Faculty).
- **Priority Weights:** how much each scheduling priority (soft preference) counts when generating the optimal schedule.
- **Dean Directives:** extra rules for the next generation run, such as keeping a faculty member off a day, a time window for a section, avoiding or requiring a room, pinning a meeting, assigning a faculty member, or changing a weight. Each directive is required or preferred.
- **Locked Fixed Blocks:** time blocks that are already taken, such as classes run by other departments (General Education, PATHFIT, NSTP) or college events.
- **Data Readiness:** the data quality and readiness check (completeness, accuracy, consistency, currentness). Critical gaps block schedule generation until they are fixed.

## College-wide rules (Dean Directives)

College-wide rules are Dean Directives too: a no-class period (for example no class crosses 12:00-13:00), a year level's class hours (for example first-year classes only from 07:30 to 17:30), an overflow day (for example Friday used only when Monday to Thursday are full, and Saturday only as the final overflow), and Mon-Wed / Tue-Thu pairs (a class that meets twice a week meets Monday and Wednesday or Tuesday and Thursday). Generic faculty labels such as TBA, PE FACULTY, NSTP FACULTY and CA FACULTY are never treated as one person, so their classes may overlap. The AI assistant adds these rules from a message, for example "Add a rule: no class crosses 12:00-13:00"; when a detail such as the year level is missing, it asks.

## Reports page

At the top of the Reports page, Schedule used in the reports picks which schedule the reports are built from. It starts on the accepted schedule; a draft can be chosen instead, and its reports then carry a "not official" notice. Reports are grouped as follows. Class timetables: Schedule per Section, per Faculty and per Room, each grouped by section, faculty member or room in day and time order, with a filter to print just one section, faculty member or room. Load and utilization: Faculty Load and Room Utilization. Summary and compliance: College Schedule Summary, Conflicts and Exceptions (problems to fix, approved exceptions with their reasons, classes not scheduled), Data Quality and Preferences, and Schedule Comparison (the accepted schedule and the term's drafts side by side). Working files, Excel only: Portal Encoding Export and Revision History. View PDF opens a printable PDF in a new tab; Download Excel saves an .xlsx file. The Portal Encoding Export is laid out for the scheduling officer to encode by hand; ORDIQ never connects to the university portal itself.

## AI Assistant page

The AI Assistant page has four tabs:

- **Briefing:** the term's figures (Scheduled, Conflicts, Unscheduled, Pending proposals), an optional AI summary, and a "Needs attention" list with links to where each issue is fixed.
- **Proposals:** changes the assistant proposed. Each shows the meeting now and the proposed slot, the quality change and whether it creates a conflict. Only the Dean can Apply or Reject a proposal.
- **History:** past conversations for the term, with search; a conversation can be continued in the chat panel or deleted.
- **Usage:** the AI provider and model in use, the tokens used against the monthly budget, the estimated cost, and the faculty matching model with its accuracy and a Retrain button.

## Chat panel

The chat panel answers questions about the selected term in English, Filipino or Taglish, using the live schedule data. The menu (three dots) starts a new conversation or opens a recent one. The assistant can check conflicts, summarize loads and room use, explain unscheduled classes, find alternative slots, recommend faculty, add Dean Directives from a message (one rule per line works well; it asks when a detail such as the year level is missing), generate a new optimal schedule and propose a change. It cannot apply a proposal, accept a schedule, delete records, edit master data or create accounts; those stay with the Dean in the workspace. Faculty names are replaced with codes before anything is sent to the AI provider and restored in the reply. When the AI provider cannot be reached, ORDIQ's built-in assistant answers instead and says so; the "Ask the AI again" button under that answer replaces it with a fresh answer from the AI once the provider is back. Pointing at one of the Dean's messages shows one action. On the latest message, the pencil edits it in place: the edited text is sent at once and answered in its place (sending it unchanged asks again). On earlier messages, the revert arrow takes the chat back to before that message without sending anything: the message and everything after it leave the chat, and its text returns to the message box to change or send again. Directives, schedules and proposals already created stay where they are.

## Notifications

The bell at the top shows how many urgent or warning items need attention for the selected term: data problems that block generation, no schedule yet, conflicts, unscheduled classes, faculty overloads and proposals waiting for review. Opening the bell lists each item with a link to fix it. "Mark all as read" clears the count; an item comes back as unread if it changes, and disappears once the problem is resolved. Read status is kept per browser.
