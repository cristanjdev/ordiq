# ORDIQ Frequently Asked Questions

Short answers to the questions the Dean asks most. Each entry lists other ways the question is asked, in English, Filipino and Taglish.

## How do I sign in to ORDIQ?

Also asked: paano mag-login, how to log in, sign in steps.

Enter the Dean username or email and the password on the sign-in page. If two-factor authentication is on, enter the 6-digit code from the authenticator app next. Only the Dean has an account; there is no sign-up page.

## What if I lose my phone with Google Authenticator?

Also asked: nawala ang phone, lost authenticator, cannot get the 6-digit code, recovery code.

On the code step of sign-in, choose "Use a recovery code" and enter one of the single-use recovery codes shown when two-factor was first set up. Each recovery code works once. If no recovery codes are left, contact your system administrator to reset the Dean account.

## How do I turn two-factor authentication on or off?

Also asked: paano i-off ang 2FA, i-on ang Google Authenticator, disable TOTP, enable authenticator.

Open Settings, go to Sign-in security, and switch "Two-factor authentication (Google Authenticator)". Saving needs the current password. Turning it off keeps the authenticator setup, so turning it back on later needs no new QR scan. With it off, anyone who learns the password can sign in.

## Why is the account locked?

Also asked: na-lock ang account, locked out, too many attempts, maling password.

After a number of wrong sign-in attempts in a row the account locks for a set time. The defaults are 5 attempts and 15 minutes. Wait for the lock to end and try again. Both numbers are set in Settings › Sign-in security (3 to 10 attempts, 1 to 1,440 minutes).

## Why was I signed out automatically?

Also asked: bakit na-logout, auto logout, session expired, auto-expire, kusang nag-sign out.

ORDIQ signs the Dean out after a period of inactivity (default 30 minutes) and after the maximum session length (default 12 hours). Both are set in Settings › Session & automatic sign-out, where the inactivity sign-out can also be turned off.

## Why does saving settings ask for my password?

Also asked: bakit hinihingi ang password sa settings, current password required.

Changes to sign-in security and automatic sign-out protect the account, so ORDIQ asks for the current password before saving them. AI Assistant settings save without it. Every saved change is recorded in the audit log.

## How do I turn off the AI Assistant?

Also asked: i-disable ang AI, patayin ang chatbot, turn off chat.

Open Settings › AI Assistant and switch it off, then save. The chat button, the AI Assistant page and its sidebar item disappear and nothing is sent to the AI provider. The rest of ORDIQ keeps working.

## What is the monthly token budget?

Also asked: token limit, AI budget, gaano karami ang tokens.

It caps how much the AI Assistant can use each month. When it is used up, the assistant falls back to ORDIQ's built-in answers until the next month. The budget is set in Settings › AI Assistant and usage is shown on AI Assistant › Usage.

## How do I create a schedule for the term?

Also asked: paano gumawa ng schedule, generate schedule steps, saan magsisimula, where do I start for a new term, first steps.

1. Make sure the term's data is complete: faculty, subjects, sections, offerings and rooms. The Data Readiness tab on Rules & Preferences shows what is missing.
2. Open Schedules and press Generate Optimal Schedule. ORDIQ creates one optimal schedule for the term.
3. Open its Evaluation, fix any unsatisfied constraints (conflicts or unscheduled classes), look over the possible conflicts of interest, then accept it.

For the whole process from the start of a semester, see "How do I use ORDIQ step by step?".

## Why is there only one schedule? Where are the candidates?

Also asked: candidate A B C, Balanced Faculty First Student First, ano ang pinagkaiba ng candidates, weight profiles, compare candidates, generate three candidates, 3 candidate schedules.

The college asked for one optimal schedule instead of several candidates, so the Dean can focus on understanding a single schedule. ORDIQ builds the best schedule it can find that satisfies the required rules, using the Dean's priority weights in a strict order: the department's rules and priorities first, then the faculty's own preferred days, times and rooms (SC-01, SC-04). The older Faculty First and Student First candidates are no longer generated. Each new generation replaces the draft; earlier drafts and the college's own imported schedule are kept for the reports and the evaluation.

## What does the schedule evaluation show?

Also asked: unsatisfied constraints, possible conflicts of interest, evaluation tab, ano ang evaluation.

The Evaluation view on the Schedules page has two lists. Unsatisfied Constraints are the required rules the schedule does not meet (unresolved conflicts) and the classes it could not place, each with the reason. Possible Conflicts of Interest are not rule breaks but are worth checking before accepting: faculty assigned more than their regular teaching load, rooms holding more students than seats, rule exceptions the Dean waived, and faculty preferences the schedule could not follow.

## What is the quality score of the optimized schedule?

Also asked: quality score, score ng schedule, ano ang score, schedule score meaning.

The quality score runs from 0 to 100 and shows how well the schedule meets the scheduling priorities (the soft preferences and their weights on Rules & Preferences). Higher is better. The independent validator computes it, and it appears on the schedule line on the Schedules page and in the reports. It does not replace the Evaluation: check there for unresolved conflicts and unscheduled classes as well.

## Why are some classes unscheduled?

Also asked: bakit may unscheduled, hindi nailagay na klase, unplaced meetings.

When a meeting cannot be placed without breaking a hard rule, ORDIQ leaves it unscheduled and states the reason instead of failing the whole schedule. Common reasons are no qualified faculty available, no free room of the right type or size, or the section's time already taken. The Schedules page and the assistant list each unscheduled meeting with its reason.

## How do I fix a conflict?

Also asked: paano ayusin ang conflict, resolve violation, may banggaan sa schedule.

Open the schedule on the Schedules page and move the meeting to another day, time, room or faculty member; each edit is checked right away. The assistant can also find conflict-free alternative slots or propose a change for the Dean to apply. If the rule is waivable (HC-04 to HC-15) and the situation is intended, record a waived exception with a written reason.

## How do I accept a schedule?

Also asked: paano i-accept ang schedule, approve the candidate, gawing official.

On the Schedules page, open the schedule and press Accept Schedule, then confirm. ORDIQ accepts it only when it has zero unwaived hard conflicts and zero unscheduled meetings. Accepting archives any previously accepted schedule for the term. "Accepted" means approved for portal encoding; university approval happens outside ORDIQ.

## Why can't I accept the schedule?

Also asked: ayaw ma-accept, hindi ma-accept ang candidate, accept failed.

ORDIQ blocks acceptance while the schedule still has unwaived hard conflicts or unscheduled meetings; the Evaluation view lists them. Fix or waive the conflicts (only HC-04 to HC-16 can be waived) and place the remaining meetings, then accept again.

## Can the AI Assistant accept a schedule or apply a change?

Also asked: kaya ba ng chatbot mag-accept, can the AI apply proposals.

No. The assistant can check, explain, generate the optimal schedule, add directives and propose a change, but it has no way to apply a proposal, accept a schedule, delete records or edit master data. The Dean does those in the workspace, and proposals are applied or rejected on AI Assistant › Proposals.

## How do I change an accepted schedule?

Also asked: paano mag-revise, edit accepted schedule, may babaguhin sa accepted.

Open the accepted schedule and press Start Schedule Revision. ORDIQ creates a new draft version from it, so edits never change the accepted version. Accept the revision when it is ready.

## How do I undo an edit?

Also asked: i-undo, balik sa dati, revert change.

On the Schedules page, press Undo Edit to reverse the last change to the open schedule.

## What is a waived exception?

Also asked: waive, documented exception, override a rule.

A waived exception lets a waivable hard rule (HC-04 to HC-15) be broken on purpose, with a written reason that is kept in the record and shown in the Conflicts and Exceptions report. Double booking of a faculty member, room or section (HC-01, HC-02, HC-03) can never be waived.

## What is a Dean directive?

Also asked: ano ang directive, add a rule for the next run, section classes only in the morning, keep a section or faculty to certain hours.

A directive is an extra rule the Dean adds for the next generation run. The types are: keep a faculty member off a day, a time window for a faculty member or a section, avoid a room, require a room, pin a meeting, assign a faculty member, change a preference weight, and four college-wide rules: a no-class period (such as a 12:00-13:00 lunch break), a year level's class hours, an overflow day, and Mon-Wed / Tue-Thu pairs. Each is required (hard: it always holds once approved, and a class that cannot fit it stays unscheduled) or preferred (soft: the schedule follows it whenever possible, weighed by its weight, and it gives way only so that every class can be placed; a breach is listed with the schedule's unmet preferences). Directives are on Rules & Preferences › Dean Directives, and the assistant can add them from a chat request. They do not change existing schedules until the schedule is generated again.

## Are the college's general scheduling rules built in, or added as directives?

Also asked: are these rules already indicated, lunch break 12:00-13:00, Friday overflow, Saturday final overflow, Mon-Wed Tue-Thu, 3-hour blocks, year level hours, TBA, PE FACULTY, general rules not subjective, where do I put college-wide rules.

Only some are built in; the rest are added once as college-wide Dean Directives, and the assistant can add them from a message.

- Built in (Required Rules): no double booking of a section, a faculty member or a room (HC-01 to HC-03); generic faculty labels such as TBA, PE FACULTY, NSTP FACULTY and CA FACULTY are never treated as one person; first- and second-year classes end by 6:00 PM (HC-16); each offering keeps its own meeting length and days (HC-13).
- Added as Dean Directives (college-wide, not tied to a section or faculty member): no class crosses 12:00-13:00 (No-class period); Friday used only as overflow and Saturday only as the final overflow (Overflow day, Saturday with the higher weight); classes that meet twice a week meet Mon-Wed or Tue-Thu (Mon-Wed / Tue-Thu pairs); each year level's class hours such as 07:30-17:30 (Year-level class hours, one per year level).
- Set per offering on the Sections page, Course Offerings tab: a laboratory in one straight 3-hour block (1 meeting of 180 minutes) or in two straight 3-hour meetings (2 meetings of 180 minutes).

There is no separate "Scheduling Constraints" tab, and Priority Weights cannot express these rules. Until a no-class period is added, ORDIQ does not keep 12:00-13:00 free.

## What are locked fixed blocks?

Also asked: fixed blocks, GenEd, PATHFIT, NSTP, klase ng ibang department.

Fixed blocks are time slots a section already uses for classes the college does not schedule, such as General Education, PATHFIT, NSTP or classes in other buildings. ORDIQ keeps those sections free at those times (HC-15). They are managed on Rules & Preferences › Locked Fixed Blocks.

## What does the Readiness Gate check?

Also asked: data readiness, kulang na data, ready na ba mag-generate, ISO 25012.

It checks the term's data for completeness, accuracy, consistency and currentness (ISO/IEC 25012) before generation. Critical gaps block generation until they are fixed, for example a term with no offerings, a subject with no qualified faculty, a section larger than every suitable room, or more required hours than the faculty or rooms can cover. Warnings, such as missing faculty availability or an outdated curriculum record, do not block.

## How do I import data from Excel?

Also asked: paano mag-import, upload workbook, Excel template.

Use the Import button on the data page and choose the completed ORDIQ data-gathering workbook (.xlsx). ORDIQ checks the file first and lists every problem by row and column in plain words; nothing is saved until the check passes.

## Where do I set when a faculty member is available?

Also asked: availability ng faculty, hindi pwede ang guro sa araw na ito.

Open Faculty, select the faculty member and use Availability to add available or unavailable days and time windows with a reason. HC-06 keeps classes inside them.

## Where do I set what subjects a faculty member can teach?

Also asked: qualifications, specialization, anong subject ang kaya ng guro.

Open Faculty, select the faculty member and use Qualifications to add subjects. HC-09 only assigns faculty to subjects they are qualified for. The faculty matching model also uses this to recommend faculty.

## Where do I change room capacity or type?

Also asked: kapasidad ng kwarto, room size, lecture or laboratory.

Open Facilities and edit the room. Capacity is checked by HC-04 and the room type (lecture or laboratory) by HC-05.

## Does ORDIQ keep student records?

Also asked: may student data ba, individual students, student ID.

No. ORDIQ stores only the number of students per section. There are no individual student names, IDs, grades or schedules anywhere in the system.

## Are faculty names sent to the AI provider?

Also asked: privacy ng faculty, pinapadala ba ang pangalan sa AI.

No. Before anything leaves ORDIQ, faculty names are replaced with codes such as ALIAS-001, and the real names are put back only in the reply shown to the Dean. Contact details, notes and raw imports are never sent.

## How do I export the schedule for the university portal?

Also asked: paano i-export, portal encoding, Excel para sa portal.

Open Reports and download the Portal Encoding Export (Excel). It is laid out for the scheduling officer to encode by hand. ORDIQ never connects to the university portal directly.

## What reports are available?

Also asked: anong reports, download PDF, print schedule, print one faculty schedule, print a section's schedule, faculty load report, room utilization report.

Class timetables (Schedule per Section, per Faculty and per Room), Faculty Load, Room Utilization, College Schedule Summary, Conflicts and Exceptions, Data Quality and Preferences, Schedule Comparison, and two Excel-only working files: the Portal Encoding Export and Revision History. On the Reports page, choose the schedule at the top (the accepted one by default), then use View PDF or Download Excel on a report. To print one section, faculty member or room, pick it in the filter on that timetable card first.

## How is Faculty Load Balance calculated?

Also asked: load balance score, paano kinukuha ang faculty load balance.

It is 100 minus the spread (standard deviation) of faculty load utilization, where each faculty member's utilization is assigned units divided by their regular maximum units. 100 means every faculty member carries the same share of their limit; lower means loads are uneven. It appears on the Dashboard; hovering the figure shows the formula.

## What does "optimized" mean in ORDIQ?

Also asked: best schedule ba ito, optimal, pinakamaganda ba, what is CP-SAT, constraint solver.

The solver minimizes a weighted sum of soft-preference penalties, with a large penalty for every unscheduled meeting. "Proven optimal" means no better schedule exists for those weights; "best found" means the time limit ended the search. It does not mean a global best for every possible priority.

## How does the faculty recommendation work?

Also asked: ML, machine learning, faculty matching model, recommended faculty.

A logistic regression model scores how well each qualified faculty member fits a subject, using past assignments, qualifications and preferences. With little history it falls back to text similarity between subject and expertise. It only recommends; it never overrides a hard rule. The model can be retrained on AI Assistant › Usage.

## What do the notifications mean?

Also asked: bell, notification count, needs attention.

The bell counts urgent and warning items for the selected term: data problems that block generation, no schedule yet, conflicts, unscheduled classes, faculty overloads and proposals awaiting review. Each item links to where it is fixed. "Mark all as read" clears the count until an item changes.

## Who can use ORDIQ?

Also asked: sino ang pwedeng gumamit, coordinator account, multiple users.

Only the Dean signs in. Program coordinators and the scheduling officer work from the exported PDF and Excel reports. There is no sign-up page; the account is created by the administrator.

## What is ORDIQ?

Also asked: ano ang ORDIQ, what does the system do, purpose.

ORDIQ ("Order Meets Intelligence") is the class scheduling and resource allocation system of the MSEUF College of Engineering. It builds the optimal schedule with a constraint solver, checks every schedule with an independent validator, recommends faculty with machine learning, and offers a chat assistant in English, Filipino and Taglish. The Dean makes every final decision.

## How does ORDIQ work?

Also asked: how does your system work, how does the system work, paano gumagana ang ORDIQ, paano gumagana ang system, explain the system, process ng system, overview.

ORDIQ turns the college's term data into one optimal class schedule, checks it, and explains what it could not satisfy. The Dean makes every final decision.

1. **Term data:** faculty (availability, qualifications, preferences and load limits), subjects, student sections with their student counts, course offerings and rooms are entered on their pages or imported from the Excel workbook. The Data Readiness check blocks generation while critical data is missing.
2. **Rules:** every schedule must meet 16 required rules (HC-01 to HC-16), such as no double booking of a faculty member, room or section, rooms large enough for the section, faculty availability and maximum load. Sixteen scheduling priorities (SC-01 to SC-16) are followed as far as possible, in a strict order: the department's rules and priorities first, then the faculty's preferred days, times and rooms. The Dean adds directives and adjusts the priority weights on Rules & Preferences.
3. **Generation:** Generate Optimal Schedule runs a constraint solver (Google OR-Tools CP-SAT). It places each class meeting on a day, time and room with a qualified faculty member, with the fewest priority penalties it can find.
4. **Checking:** an independent validator rechecks the schedule against all 16 required rules. The Evaluation lists the unsatisfied constraints (conflicts and unscheduled classes) and the possible conflicts of interest (overloaded faculty, rooms over capacity, waived exceptions and unmet faculty preferences).
5. **Review and acceptance:** the Dean reads the schedule by year level, section or weekday, edits meetings (each edit is checked at once) and accepts the schedule when no unresolved conflict or unscheduled class remains.
6. **Output:** Reports produce PDF and Excel timetables and summaries, and the Portal Encoding Export, which the scheduling officer encodes in the university portal by hand. ORDIQ never connects to the portal itself.

Alongside these, a machine learning model (logistic regression) recommends best-fit faculty for a subject, and the AI Assistant answers questions about the term in English, Filipino and Taglish. Faculty names are replaced with codes before anything is sent to the AI provider.

## How do I use ORDIQ step by step?

Also asked: instruct me how to use this system step by step, how to use the system, paano gamitin ang ORDIQ, paano gamitin ang system, step by step guide, user guide, tutorial, getting started, saan magsisimula.

1. Choose the semester in the term selector at the top. To start a new semester, choose "+ Add new semester…" at the end of that list.
2. Enter or update the term's data on Faculty (availability, qualifications, preferences), Subjects and Sections (subjects, student sections, course offerings) and Facilities. Each page can also import the official Excel workbook; the import is checked before anything is saved.
3. Open Rules & Preferences. On the Data Readiness tab, fix any critical gaps. Then review the Priority Weights, Dean Directives and Locked Fixed Blocks.
4. Open Schedules and press Generate Optimal Schedule. ORDIQ builds one optimal schedule for the term and opens its Evaluation.
5. Work through the Evaluation. Fix unresolved conflicts and unscheduled classes by moving meetings in the Spreadsheet Grid or Weekly Timetable, or record a waived exception with a written reason where the rule allows it. Look over the possible conflicts of interest. The Year Level and Section filters show the schedule of one year level or one section at a time.
6. Press Accept Schedule once no unresolved conflict or unscheduled class remains. It becomes the term's official schedule in ORDIQ.
7. Open Reports to print the timetables per section, faculty member and room, and give the Portal Encoding Export to the scheduling officer to encode in the university portal.

The AI Assistant can help at any step: ask it about conflicts, faculty loads, rooms or unscheduled classes, or ask it to propose a change for the Dean to apply.

## What are the hard constraints?

Also asked: list the hard rules, mandatory rules, HC list, ano ang mga hard constraints.

Every schedule must meet sixteen hard rules. HC-01 a faculty member teaches one class at a time. HC-02 a room hosts one class at a time. HC-03 a section attends one class at a time. HC-04 room capacity fits the section. HC-05 room type matches (lecture or laboratory). HC-06 faculty only when available. HC-07 faculty within maximum load. HC-08 all required meetings and hours scheduled. HC-09 faculty qualified for the subject. HC-10 rooms only when available. HC-11 inside allowed hours and outside official breaks. HC-12 required Dean directives respected. HC-13 required duration and meeting pattern. HC-14 calendar and maintenance restrictions. HC-15 sections clear of their fixed blocks. HC-16 no first- or second-year class ends after 6:00 PM (the college's rule on evening classes for lower years). HC-01 to HC-03 can never be waived; the rest can be waived with a written reason. They are listed on Rules & Preferences › Hard Constraints.

## What languages does the assistant understand?

Also asked: Tagalog, Filipino, Taglish, English, pwede bang mag-Tagalog.

The AI Assistant understands and replies in English, Filipino and Taglish, and answers in the language of the question.

## HC-01: A faculty member teaches one class at a time

Also asked: faculty double booking, sabay na klase ng guro.

A faculty member cannot have two classes at the same time. Never waivable. Fix it on the Schedules page by moving one meeting or assigning another faculty member.

## HC-02: A room hosts one class at a time

Also asked: room double booking, dalawang klase sa isang kwarto.

A room cannot hold two classes at the same time. Never waivable. Fix it on the Schedules page by moving one meeting to another time or room.

## HC-03: A section attends one class at a time

Also asked: section double booking, sabay na klase ng section.

A section cannot have two classes at the same time. Never waivable. Fix it on the Schedules page.

## HC-04: Room capacity fits the section

Also asked: masyadong maliit ang kwarto, capacity.

The room must seat the section's student count. Waivable with a reason. Adjust room capacity on Facilities or section counts on Sections.

## HC-05: Room type matches the requirement

Also asked: laboratory sa lecture room, room type.

Laboratory meetings need a laboratory and lecture meetings a lecture room. Waivable with a reason. Room types are set on Facilities.

## HC-06: Faculty are scheduled only when available

Also asked: faculty availability conflict.

Classes must fall inside the faculty member's available time. Waivable with a reason. Availability is set on the Faculty page.

## HC-07: Faculty stay within maximum teaching load

Also asked: overload, sobra ang units.

A faculty member's units may not exceed the maximum for their employment type. Waivable with a reason. Load limits are on the Faculty page.

## HC-08: All required meetings and contact hours are scheduled

Also asked: kulang ang oras, missing meetings.

Every offering gets all its required meetings and contact hours. Waivable with a reason. Offerings are on the Sections page, Course Offerings tab.

## HC-09: Faculty specialization matches the subject

Also asked: hindi qualified ang guro.

Faculty teach only subjects they are qualified for. Waivable with a reason. Qualifications are on the Faculty page.

## HC-10: Rooms are used only when available

Also asked: room not available.

Classes may use a room only during its available times. Waivable with a reason. Room availability is on Facilities.

## HC-11: Classes stay inside allowed periods and avoid official breaks

Also asked: sobrang aga o gabi, operating hours.

Classes must fall within the term's allowed days and hours (07:30 to 20:30 by default). Waivable with a reason. Term hours are on the Sections page, under Programs & Academic Terms. ORDIQ sets no lunch break by default; a break such as 12:00-13:00 is added as a No-class period on Rules & Preferences › Dean Directives.

## HC-12: Required Dean directives are respected

Also asked: hard directive.

Directives marked hard must hold in every generated schedule. Waivable with a reason. Directives are on Rules & Preferences › Dean Directives.

## HC-13: Each class follows its required duration and meeting pattern

Also asked: meeting pattern, duration.

Each meeting keeps its required length and day pattern. Waivable with a reason. Patterns come from the offering on the Sections page.

## HC-14: Calendar and maintenance restrictions are respected

Also asked: maintenance, holiday.

Rooms under maintenance and restricted calendar periods are not used. Waivable with a reason. Maintenance periods are on Facilities.

## HC-15: Sections stay clear of their fixed blocks

Also asked: GenEd conflict, PATHFIT conflict.

A section's locked fixed blocks (classes run by other departments) stay free. Waivable with a reason. Fixed blocks are on Rules & Preferences › Locked Fixed Blocks.

## HC-16: No evening classes for lower years

Also asked: evening class first year, gabi na klase, late class second year.

First- and second-year sections have no class that ends after 6:00 PM. This is the college's own rule (lower years must not have evening classes). Generate never places such a class; the validator flags one in an imported or edited schedule. Waivable with a reason, for example a section whose only free laboratory time is in the evening.

## Soft preferences SC-01 to SC-08

Also asked: soft constraints, preferences, objective weights.

SC-01 honor faculty preferred days and times. SC-02 balance teaching loads. SC-03 minimize vacant gaps for faculty and sections. SC-04 use preferred rooms. SC-05 distribute classes evenly across the week. SC-06 minimize changes from the existing schedule when regenerating. SC-07 prefer faculty with a strong subject match. SC-08 use rooms efficiently, such as not putting 15 students in a 40-seat room. Their weights are set on Rules & Preferences › Priority Weights; a preference counts only once it is approved.

## Soft preferences SC-09 to SC-16

Also asked: student preferences, survey preferences.

Student-focused scheduling priorities: SC-09 avoid evening classes for lower-year sections; since the college made this a required rule (HC-16), SC-09 only matters where the Dean waived that rule. SC-10 give lower-year sections priority. SC-11 keep laboratories away from late hours. SC-12 spread major and mathematics subjects across days. SC-13 keep a break between long back-to-back classes. SC-14 avoid a late class followed by an early class the next day. SC-15 place PATHFIT late in the day or before a vacant period. SC-16 limit very early starts. Each needs approval before it counts, and some pull against each other.
