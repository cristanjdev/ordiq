# ORDIQ Dean User Guide & Portal Encoding Workflow

**System:** ORDIQ ("Order Meets Intelligence"): Intelligent Class Scheduling and Resource Allocation
**Target Users:** Dean of the College of Engineering (System Operator) & Scheduling Officer (Portal Encoder)

---

## 1. Signing In (Dean-Only Access)

1. Open the ORDIQ sign-in page and enter the Dean username or email and the password.
2. If two-factor authentication is on, enter the 6-digit code from Google Authenticator (or another authenticator app). The first sign-in shows a QR code to scan and single-use recovery codes to keep offline.
3. Only the Dean has an account; there is no sign-up page.

---

## 2. Step-by-Step Scheduling Workflow

ORDIQ generates **one optimal schedule** per term, with an evaluation of what it could not satisfy. It no longer generates three candidate schedules (Balanced, Faculty First, Student First); that was the original study design.

### Step 1: Choose or Add the Semester
1. Choose the semester in the term selector at the top of the screen.
2. To start a new semester, choose **+ Add new semester…** at the end of that list. It is filled in as the semester after the latest one and starts as a Draft.

### Step 2: Enter or Import the Term Data
1. Open **Faculty**, **Courses & Sections** and **Rooms & Laboratories** from the left sidebar.
2. Enter records on each page, or import the official Excel workbook (`templates/ordiq-data-gathering-workbook.xlsx`). ORDIQ checks an import first (a dry run) and reports every row or column problem in plain words before anything is saved.
3. On **Rules & Preferences › Data Readiness**, fix any critical gaps. They block schedule generation until resolved.
4. Review **Priority Weights**, **Dean Directives** and **Locked Fixed Blocks** on the same page.

### Step 3: Generate the Optimal Schedule
1. Open **Schedules** and press **Generate Optimal Schedule**.
2. ORDIQ builds the best schedule it can find that satisfies the required rules (`HC-01` to `HC-16`), following the college's strict order of priority: department rules first, then faculty preferences. An independent validator rechecks it.
3. The **Evaluation** opens with two lists: **Unsatisfied Constraints** (unresolved conflicts and unscheduled classes) and **Possible Conflicts of Interest** (overloaded faculty, rooms over capacity, waived exceptions and unmet faculty preferences).

### Step 4: Review, Edit and Accept
1. Read the schedule in the **Spreadsheet Grid** or the **Weekly Timetable**. Filter by **Year Level**, **Section** or weekday to see one year level or one section at a time.
2. Move a meeting to another day, time, room or faculty member; each edit is validated at once. Pin entries to keep them in place when generating again.
3. Where a waivable rule (`HC-04` to `HC-16`) needs an override, record a **waived exception** with a written reason. Double booking of a faculty member, room or section (`HC-01`, `HC-02`, `HC-03`) can never be waived.
4. Press **Accept Schedule** once no unresolved conflict and no unscheduled class remain. It becomes the term's official schedule in ORDIQ.

---

## 3. Using the AI Assistant (English, Filipino & Taglish)

Open the chat from the round ORDIQ button at the bottom right, or the **AI Assistant** page. Examples:
- *"Check schedule conflicts for Engr. Maria Clara Santos"*
- *"Kumusta ang room utilization at lab usage natin?"*
- *"Sino ang bagay magturo ng CPE-101 ayon sa specialization?"*
- *"Huwag bigyan ng early class si Engr. Maria Clara Santos tuwing Lunes"*
- *"Propose a change to move offering OFF-CPE-1A-CPE101 to Wednesday"*

> **Important Boundary:** The AI Assistant can never apply a proposal, accept a schedule, or delete data on its own. When it creates a **Change Proposal**, the Dean clicks **Apply** or **Reject** on AI Assistant › Proposals.

---

## 4. Exporting Reports & Manual Portal Encoding (`Q-14`)

1. Open **Reports** and choose the schedule the reports are built from (the accepted schedule by default; a draft carries a "not official" notice).
2. View as **PDF** or download **Excel (`.xlsx`)**: Schedule per Section, per Faculty and per Room; Faculty Load; Room Utilization; College Schedule Summary; Conflicts and Exceptions; Data Quality and Preferences; Schedule Comparison.
3. For the Scheduling Officer: download the **Portal Encoding Export (`.xlsx`)**, which lists `TermCode`, `SectionCode`, `SubjectCode`, `Component`, `DayCode`, `StartTime`, `EndTime`, `RoomCode` and `FacultyName` for encoding by hand into the MSEUF portal. ORDIQ never connects to the portal itself.
