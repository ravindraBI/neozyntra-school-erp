# NeoZyntra School ERP — Exhaustive Legacy vs New ERP Gap Analysis

> **Audit Scope:** Read-only automated full index + line-by-line comparison of all 4 files inside `_legacy_reference/` against the current Next.js App Router + Supabase ERP (`src/**`, `supabase/master_schema.sql`). Zero application, UI, or database files were modified.  
> **Gitignore Check:** Confirmed `_legacy_reference/` is ignored in [`.gitignore`](../.gitignore) (line 36).

---

## 0. Automated Full Index Summary

| Legacy File | Lines | Key Artifacts Indexed |
|---|---:|---|
| `_legacy_reference/Code.gs` | 25,260 | **549** top-level functions (incl. `doGet`, `doPost`, 41 sheet schemas, triggers, RBAC helpers, dual fee engines, bulk marksheets, timetable matrix, parent-student sync) |
| `_legacy_reference/index.html` | 37,739 | **141** React components/views/modals, **36** `MENU_CATALOG` sidebar items, **120** unique direct `google.script.run.*` RPCs (**199** call sites + `gsrCall` & 11 bracket-dispatched CRUD actions), **34** DataTables CSV/PDF/Print configs |
| `_legacy_reference/students_attendance.html` | 1,090 | **16** JS functions, **3** direct RPCs (`getTeacherAttendancePortalInit`, `getPortalClassAttendanceData`, `savePortalClassAttendance`), Hindi WhatsApp attendance report modal |
| `_legacy_reference/teachers_marks.html` | 1,374 | **17** JS functions, **4** direct RPCs (`getTeacherExamPortalData`, `getSubjectsForExamClass`, `getExamStudentsWithMarks`, `saveTeacherMarksBulk`), dual Theory/Practical entry with Enter-key navigation |

**Current Next.js ERP Inventory:**
- **45** Supabase tables queried across `src/` (19 in `supabase/master_schema.sql`; remaining Phase 3/4 tables are live in Supabase & queried via API routes).
- **2** portals: Admin/Staff Dashboard (`/dashboard/**`, 32 routes) and Teacher Mobile PWA (`/teacher/**`, 5 routes) + Super Admin Console (`/super-admin`).
- **Roles:** `super_admin`, `school_admin`, `teacher`, `accountant`, `staff`.

> **Legacy Defect Found During Indexing:** `index.html:L12710` calls `google.script.run.deleteStudent(...)`, which has **no top-level implementation** in `Code.gs` (only `deleteStudentTc` exists at `Code.gs:L18703`). Also note duplicate shadowed definitions in `Code.gs` (`getClassMarksheet`, `getExamDistributionData`, `safeGetSheet`, `safeGetExamRow`, `safeClassesMap`, `safeSchoolSettings`, `safeSubjectsMap`, `safeComputeGrade`, `safeToIso` appear at both `L16774-L16868` and `L16873-L17000`).

### Legacy Sheet Inventory (41 Schemas in `Code.gs:L4-L380`)
`Users`, `Classes`, `Subjects`, `Teacher_Assignments`, `Students`, `Parents`, `Parent_Students`, `Exams`, `Marks`, `Attendance`, `Fee_Structure`, `Fee_Payments`, `Fee_Dues`, `Discipline`, `Conduct`, `Activities`, `Complaints`, `Notices`, `Helpdesk_Tickets`, `Lesson_Plans`, `Teaching_Logbook`, `Documents`, `School_Periods`, `Timetable`, `School_Settings`, `School_Calendar`, `PTM_Slots`, `PTM_Bookings`, `Substitutes`, `Assets`, `Asset_Maintenance`, `Stock_Items`, `Stock_Transactions`, `Logs`, `Admissions`, `Account_Transactions`, `TC_Records`, `Master_Timetable`, `Family_Fee_Ledger`, `Fee_Transactions`, `Fee_Concessions`. *(Plus migration lookup tabs `Legacy_Family_Fees` / `NEPS FEES DATA STRUCTURE` and `Legacy_Slip_Register` / `Slip Register`.)*

---

## A. Missing Whole Modules / Views

Features/portals that exist as complete routes, roles, or tabs in legacy but have **no equivalent module or portal** in the new ERP:

| # | Missing Module / Portal | Legacy Functions & Lines (`Code.gs` / `index.html`) | New ERP Status & Recommended Home |
|---|---|---|---|
| A1 | **Student Self-Service Portal** | `tryStudentAuth` (`Code.gs:L1495`), `_studentSelfInfo` (`L1592`), `getStudentDashboardData` (`L14228`), `_resolveSelfStudentId` (`L17629`), `MENU_PRIORITY.student` (`index.html:L4365`) — 18 menu items: Dashboard, Timetable, Attendance, Marks, Hall Tickets, Exams, Notices, Calendar, Fee Payments/Structure, Activities, Conduct, Discipline, Documents, Helpdesk, Complaints, Account, About | **Missing entirely.** No `student` role in `user_profiles` CHECK (`master_schema.sql:L41`), no `/student/**` route. Add role + portal or keep out-of-scope if B2B-staff-only. |
| A2 | **Parent Self-Service Portal** | `tryParentAuth` (`Code.gs:L1546`), `_parentSelfInfo` (`L1610`), `getParentDashboardData` (`L14456`), `_resolveParentChildrenIds` (`L17643`), `getParentIdFromLogin` (`L12382`), `MENU_PRIORITY.parent` (`index.html:L4367`) — 19 menu items including PTM self-booking, child's attendance/marks/hall tickets/fees/notices/complaints/helpdesk | **Missing entirely.** No `parent` role, no `/parent/**` route. Parents exist only as admin-managed records in `/dashboard/parents`. |
| A3 | **Enterprise Family Fees & Slip Hub (Family-Level Accounting)** | `syncAllFamilyFeeLedgers` (`Code.gs:L22959`), `_efRecalculateSingleFamilyLedger` (`L23275`), `getEnterpriseFeesBundle` (`L23477`), `recordEnterpriseFeeReceipt` (`L23786`), `cancelEnterpriseFeeReceipt` (`L23947`), `updateFamilyFeeAccount` (`L23991`), `regenerateEnterpriseReceiptPdf` (`L24054`), `runAcademicSessionFeeRollover` (`L24099`), `migrateLegacyFeesSheetsToEnterprise` (`L24148`); `EnterpriseFeesHubView` (`index.html:L6404`) with 5 tabs: Family Ledger, Daily Slip Register & EOD, Pivot Analytics, Recovery & Reminders, Legacy Migration & Rollover | **Partial conceptual overlap only.** New ERP collects **per-student dues** (`student_fee_dues` + `fee_transactions`) and only *displays* sibling balances in `FeeCollectionTab`. It lacks a dedicated family-level ledger table, consolidated sibling payment receipt, EOD closing/missing-slip register, pivot analytics tab, and session rollover tool. Belongs as new tabs/mode inside `/dashboard/fees`. |
| A4 | **Supervisor & Clerk Distinct Roles + Dedicated Dashboards** | `getSupervisorDashboardData` (`Code.gs:L14628`), `getClerkDashboardData` (`L14798`), `isAdminOrClerk` (`L3968`), `isClerkBasicView` (`L595`), `MENU_PRIORITY.supervisor` & `MENU_PRIORITY.clerk` (`index.html:L4361-L4362`) | **Missing.** New ERP has `accountant` and generic `staff`, but no `supervisor` (academic oversight, read-all, write discipline/conduct/substitutes/notices/helpdesk, verify docs) and no `clerk` (admissions/students basic-view with Aadhaar/medical masked, fees, accounts, TC, assets/stock, read-only attendance). |
| A5 | **Academic Session Fee Rollover & Legacy Sheet Fee Migration Tool** | `runAcademicSessionFeeRollover` (`Code.gs:L24099`), `migrateLegacyFeesSheetsToEnterprise` (`L24148`), `_efReadLegacyFamilyLookup` (`L22828`), Tab 5 of `EnterpriseFeesHubView` (`index.html:L7302`) | **Missing entirely.** No 1-click carryover of unpaid balances from Session A → Session B "Previous Session Arrears", and no dry-run tally reconciliation importer for legacy fee/slip sheets. Belongs in `/dashboard/fees` (new Tools tab) or `/dashboard/import`. |
| A6 | **School Users / Staff Accounts Manager (Separate from Teachers)** | `getAllUsers` (`Code.gs:L1653`), `addUser` (`L1671`), `updateUser` (`L1734`), `deleteUser` (`L1786`), `adminResetUserPassword` (`L17130`), `UsersView` (`index.html:L7750`) | **Missing dedicated UI.** New ERP only provisions login accounts per teacher (`/api/school/teachers/[id]/login`) and resets passwords from Super Admin (`/api/super-admin/schools/[id]/reset-password`). School Admin has no general user management page for clerks/accountants/supervisors/non-teaching staff (with `EmergencyContact`, `Qualification`, `Address`, `Gender`, `DOB`, password reset, active toggle). Belongs in `/dashboard/settings` or new `/dashboard/users`. |
| A7 | **Multi-Stage Admissions Registration Pipeline** | `ADMISSION_HEADERS` (55 cols, `Code.gs:L146`), `getAllAdmissions` (`L4078`), `addRegistration` (`L4174`), `updateRegistration` (`L4205`), `confirmAdmission` (`L4244`), `enrollAdmission` (`L4293`), `rejectAdmission` (`L4407`), `_closeAdmission` (`L4412`), `deleteAdmission` (`L4440`), `AdmissionsView` (`index.html:L8857`) | **Different / Missing pipeline.** New ERP's `/dashboard/admissions` is a direct **single-step "Enroll Student"** form. Legacy has a full **5-stage pipeline** (`registered → admitted → enrolled`, plus `rejected`/`cancelled`) with `REG-YYYY-NNNN` numbers, Registration Fee (`REGF-YYYY-NNNN`), Admission Fee (`ADMF-YYYY-NNNN`), previous TC number, entry point (`session_start`/`mid_session`), and conversion tracking. Belongs as a Pipeline tab inside `/dashboard/admissions`. |
| A8 | **Teacher/External App JSON REST Gateway (`doPost`)** | `doPost` (`Code.gs:L19769-L20040`) — 40+ strict-scoped teacher API actions + `login` + `getSchoolSettings` | **Superseded by Next.js `/api/teacher/**`**, except several endpoints (`getTeacherFullStudentsBundle`, `updateStudentByClassTeacher`, `generateStudentReportCardPdfLink`, `getClassTeacherExamOverview`, `getClassTeacherStudentAttendanceHistory`, `getClassDatePresentCount`) have no new ERP API equivalents yet (detailed in Section B). |
| A9 | **Google Calendar Bell & Lecture Alert Sync + Automated Triggers** | `syncTimetableToGoogleCalendar` (`Code.gs:L20863`), `runDailyMorningTimetableCalendarSync` (`L21038`), `setupDailyTimetableCalendarTrigger` (`L21045`), `installStudentsToParentsLiveTriggers` (`L21773`), `installParentStudentsLiveTriggers` (`L22448`) | **Not built (Google-ecosystem specific).** If desired in new ERP, replace with `.ics` calendar feed export or push/WhatsApp morning schedule alerts inside `/dashboard/timetable`. |
| A10 | **Auto-Sync Students ↔ Parents Engine (Exact Scoring & Deduplication)** | `syncAllStudentsToParentsBulk` (`Code.gs:L21363`), `syncSingleStudentRowToParents` (`L21580`), `syncAllParentStudentsExactBulk` (`L22131`), `_psScoreParentStudentMatch` (`L22027`), `_psAreConfirmedSiblings` (`L22097`), buttons in `ParentsView` (`index.html:L15726, L15751`) | **Partial.** New ERP links families automatically *at admission time* by 10-digit phone (`src/lib/school/families.ts`), but has **no batch reconciliation / re-link / sibling-scoring repair tool** for imported or edited records. Belongs in `/dashboard/parents`. |

---

## B. Missing Sub-Features, Fields & Buttons Inside Existing Modules

### B1. Students & Admissions (`/dashboard/students`, `/dashboard/admissions`, `StudentDrawer.tsx`)
Legacy `STUDENT_HEADERS` has **63 columns** (`Code.gs:L96`) vs **17 fields** in new ERP (`src/types/students.ts`).

- **Missing MP / Indian Government & Bank Fields** (`Code.gs:L96`):
  - `ApaarID` (APAAR / ABC ID)
  - `PenNo` (Permanent Education Number — UDISE+)
  - `ScholarNo` (Scholar Register Number — also used on TC, ID Cards, Hall Tickets)
  - `NameAsPerAadhar` (Name exactly as printed on Aadhaar card)
  - `FamilySamagraID` (8-digit Family Samagra ID, separate from member Samagra ID)
  - `Caste` (specific caste/sub-caste, separate from reservation `category`)
  - `AccountHolderName`, `AccountNumber`, `IFSCCode`, `BankName` (student/parent bank details for MP scholarship / DBT)
  - `PrevSchoolContactNo` & `PreviousSchool` *(critical: legacy fee logic checks `PreviousSchool` to trigger admission fee!)*
- **Missing Academic, Transport, Medical, Welfare & Safeguarding Fields** (`Code.gs:L96`):
  - Split `FirstName`/`MiddleName`/`LastName`, `BloodGroup` (exists in DB/reports/ID cards, **missing from Admission form & `StudentDrawer`!**), `Religion`, `Email`, `City`/`State`/`PinCode`
  - `FatherOccupation`, `FatherMobile` (distinct from student/family phone), `MotherOccupation`, `MotherMobile`
  - `GuardianName`, `GuardianRelation`, `GuardianMobile` (student-level; new ERP puts guardian fields only on `families`)
  - `TransportRequired`, `TransportRoute`, `MedicalNotes`, `HouseName`, `AdmissionType` (`new|transfer|re_admission`)
  - `ConcessionPercent` (student-level waiver %)
  - International/safeguarding fields: `Nationality`, `MotherTongue`, `HomeLanguage`, `EnglishProficiency`, `CurriculumTrack`, `PrimaryContactParent`, `AuthorizedPickupPersons`, `DietaryRequirements`, `Allergies`, `SpecialNeeds`
- **Missing Student Directory Quick-Filter Checkboxes** (`index.html:L12840-L12884`):
  - Filter by `Has Aadhaar`, `Has PEN No`, `Has APAAR`, `Has Samagra`, `Has Bank Details`, `Admission Type`, `Gender`, `Category`
- **Missing Student Drill-Down Modals / Tabs** (`index.html:L12587-L12628`, `L13891-L15410`):
  - Inline row action buttons opening student-scoped modals: **Fees Summary & Monthly Dues**, **Attendance Report (date range)**, **Exam Results / Printable A4 Marksheet**, **Linked Parents**, **Discipline History**, and **Issue T.C. shortcut** directly from the student row.
- **Missing Student Photo Upload & Class Teacher Edit Workflow** (`Code.gs:L24741-L25045`):
  - `getTeacherFullStudentsBundle` & `updateStudentByClassTeacher`: Lets designated **Class Teachers** view full MP/ID details and **edit/update student records + upload camera/gallery photo** for their own class inside `/teacher/more` (new ERP Teacher App students list is read-only Call/WhatsApp only, and photo upload exists only in Admin ID Card Studio).
- **Missing Student Delete Action** (`index.html:L12595`): *(Note: legacy called missing `deleteStudent`; new ERP only changes status to `tc_issued`/`discontinued`—add soft-delete if required by Admin).*
- **Missing Multi-Step Admission Receipt & Conversion Fields** (`Code.gs:L146`):
  - `RegistrationNumber`, `RegistrationFee` + Mode + `REGF-` receipt, `AdmissionFee` + Mode + `ADMF-` receipt, `TransferCertificateNumber`, `LastClassAttended`, `AppliedForGrade`, `EntryPoint`, `RejectionReason`, `ProcessedBy`.
- **Missing Bulk Import Fields** (`src/lib/import/templates.ts`):
  - Student Excel template lacks `aadhaar_no`, `scholar_no`, `pen_no`, `apaar_id`, `family_samagra_id`, `caste`, `blood_group`, `previous_school`, `religion`, bank fields, and `father_mobile`/`mother_mobile`. Also lacks a bulk **Parents** or **Fee/Slip** importer.

### B2. Parents & Guardians (`/dashboard/parents`)
- **Missing Legacy Parent Fields** (`Code.gs:L158`):
  - `Nationality`, `PreferredLanguage`, `PreferredContactMethod` (`email/sms/whatsapp/phone/app`), `WhatsAppNumber` (separate from voice mobile), `Employer`, `JobTitle`, `WorkEmail`, `WorkPhone`, `PreferredBillingContact`, `NotificationPreferences` (CSV), `EmergencyOnly`, `PhotoURL`, `City`, `Country`, `PostalCode`, `NumberOfChildren`, `AnnualIncome` (for RTE/scholarship eligibility).
- **Missing Actions/Modals** (`index.html:L15903-L16317`):
  - **Linked Students Modal** with explicit `linkParentStudent`, `unlinkParentStudent`, `setPrimaryContact`, and eligible-students search.
  - **Parent Combined Fees Modal** (`getParentFeesSummary`).
  - **1-click "Sync Students → Parents"** and **"Sync Sibling Links"** reconciliation buttons (`Code.gs:L21563, L22380`).
  - **Parent Password / Login Provisioning** (depends on A2).

### B3. Fees, Family Ledger, Concessions & Slips (`/dashboard/fees`)
- **Missing Split Payment & Physical Slip Tracking** (`Code.gs:L119-L125`, `L23786`, `index.html:L7445-L7575`):
  - Single receipt accepting **Cash + Online simultaneously** (`CashAmount` + `OnlineAmount` + `OnlineChannel` + `UTR_RefNo`). New ERP only allows **1 `payment_mode`** per receipt (`src/app/api/school/fees/collect/route.ts`).
  - **Physical Slip Book No (`PhysicalSlipNo`, e.g., `E2429`)** field with **server-side duplicate blocking** across valid transactions.
  - **Skipped / Missing Physical Slip Sequence Checker** (`Code.gs:L23714-L23730`) warning banner in Slip Register for gaps in the latest 100 slips of each prefix series.
- **Missing Family-Level Ledger UI & Controls** (`index.html:L6404-L7750`):
  - **Family Fee Ledger Table** with 1 row per family showing Old Fees Arrears, Current Yearly, Concession, Net Payable, Cash Paid, Online Paid, Old Cleared, Current Cleared, Balance Due, Paid %, Recovery Status badge (`Cleared / On Track / Low / Zero Paid`), Installment Count, Last Payment Date.
  - **Live Slicers:** Recovery Status pipeline, Primary Class, **Village/Area slicer** (parsed from address), Siblings Count (`1, 2, 3, 4+`), "Old Arrears Only" filter.
  - **Edit Family Fee Account Modal** (`updateFamilyFeeAccount`): adjust opening `OldFeesArrears`, override `CurrentYearlyFees`, edit Notes, add family-level concession audit entry.
  - **Family Fee Statement Detail Modal** (`FamilyLedgerDetailModal`): full installment/slip history across all children.
  - **Sync Ledgers button** (`syncAllFamilyFeeLedgers`) with automatic 3rd/4th child smallest-class waiver detection.
  - **Pivot Analytics Tab:** Village/Area recovery matrix, Class-wise recovery matrix (click-to-filter back to Ledger), Monthly Cash vs Online pivot.
  - **Targeted Recovery & WhatsApp Reminder Center:** Filter defaulters by max Paid %, Village, Class; toggle **Hindi vs English** WhatsApp reminder template; download Defaulter Call Sheet PDF.
  - **EOD Closing Strip:** Today's slip count, Cash total, Online total, MTD total, First Slip → Last Slip range.
- **Missing Fee Structure & Legacy Payment Fields** (`Code.gs:L207, L215`):
  - `LateFeePerDay` on fee structures and `LateFee` on payments/receipts.
  - `InstallmentsAllowed`, `InstallmentCount`, `TaxPercent` (GST/VAT), `Description` on `fee_structures`.
  - **Payment Refund workflow** (`refundPayment`, `Code.gs:L16207` — `RefundAmount`, `RefundDate`, `RefundReason`, status `refunded`) — new ERP only supports full receipt *cancellation*, not partial/full *refund*.
  - **Bulk Fee Payment entry** (`addPaymentsBulk`, `Code.gs:L7734`).
  - **Email Fee Receipt button** (`emailFeeReceipt`, `Code.gs:L16124`).
  - **Custom Receipt Number override** on entry (if backfilling historical books).
  - **Auto-Dues Backfill from Admission Month Forward** (`generateStudentDues` / `backfillAllDues`, `Code.gs:L17544-L17627`) — new ERP generates dues one `billing_period` at a time via `GenerateDuesTab`, not automatically month-by-month from each student's `admission_date`.
  - **Concessions Audit enhancements:** Family-level concession tag (`ParentID`, `StudentScope`), Concession Type (`Multi-Child Waiver`, `Principal Waiver`, `Legacy Discount`, `RTE`, etc.), `ApprovedDate`, `Status`.
  - **Archived PDF Storage & On-Demand Regenerate** (`_efGenerateAndArchiveReceiptPdf`, `regenerateEnterpriseReceiptPdf`) — new ERP prints on-the-fly HTML (`/dashboard/fees/receipt/[id]`), doesn't archive immutable PDF files in structured folders (`<Session>/<Class>/<Family>/<Students>`).

### B4. Attendance (`/dashboard/attendance` & `/teacher/attendance`)
- **Missing `students_attendance.html` Features in `/teacher/attendance`** (`_legacy_reference/students_attendance.html:L618-L1086`):
  - **Live Student Search Bar** (filter by Name / Roll No / Admission No) — **missing** in `src/app/teacher/attendance/page.tsx`!
  - **Quick Toggle Card UX** (tap anywhere on student card to flip Present ↔ Absent, large default-Present flow) + **Live Counter Strip** (Total / Present / Absent).
  - **Unsaved changes (`isDirty`) guard** before leaving/reloading.
  - **Post-Save Hindi Daily Attendance Report Modal** with **1-click WhatsApp Group Share** + **Copy Message** button (`buildHindiAttendanceReport`, `L900-L942`: school banner, Hindi weekday name, Total/Present/Absent/%, numbered absent list with Roll No, motivational Hindi note). New ERP only sends *individual* per-student WhatsApp absentee alerts.
  - **Half-Day (`HD`) and Leave (`LV`) buttons** in Teacher Mobile App (present in Admin tab `StudentAttendanceTab`, omitted in `/teacher/attendance` which only has `P / A / L`!).
- **Missing Core Attendance Backend/Admin Features** (`Code.gs:L200, L6822-L7203, L9887`):
  - **Subject-Wise / Period-Wise Attendance Mode** (`mode: 'daily' | 'subject_wise'`, `subjectId`, `periodNumber`). New ERP only tracks daily attendance.
  - **Attendance Lock / Unlock (EOD Freeze)** (`lockAttendance`, `Code.gs:L7078` — `IsLocked`, `LockedAt`; prevents teachers from editing after Admin locks).
  - **Holiday Blocking Validation** (`CALENDAR_HEADERS.IsHoliday` — "blocks attendance" per `Code.gs:L319`). Verified zero holiday checks exist in `src/app/api/school/attendance/students/route.ts`.
  - **Recent Attendance History Strip** inside marking view (`getRecentAttendanceForClass`, `Code.gs:L7106`).
  - **Class Teacher Student Attendance History** drill-down (`getClassTeacherStudentAttendanceHistory`, `Code.gs:L19144`).

### B5. Exams, Marks Entry & Results (`/dashboard/exams` & `/teacher/marks`)
- **Missing `teachers_marks.html` Features in `/teacher/marks`** (`_legacy_reference/teachers_marks.html:L652-L1370`):
  - **Filter to ONLY Unpublished (Open) Exams** (`L669`) — new ERP shows published exams in the dropdown too (read-only lock banner).
  - **Enter-Key Fast Keyboard Navigation** (`Th → Pr → Next student Th` / `Enter → Next student`, `L1189-L1214`) + `inputmode="decimal"` + **`step="0.5"`** half-mark support!
  - **Live Progress Bar & Counter** (`filled/total (%)` + dynamic `Save (X/Y)` button text, `L1230-L1273`).
  - **Student Search Bar** (Name / Roll / Adm No) inside marks entry (`L724-L739`).
  - **Per-Student Remarks Input** (`rem_${stu.ID}`, `L997-L1005`) saved with marks!
  - **Unsaved changes (`beforeunload` `isDirty`) warning** (`L645-L650`).
  - **Re-sync / Refresh Subject Marking Scheme button** (`reloadSubjectData`, `L752-L768`).
- **Missing Exam / Subject / Marks Schema & Workflow Features** (`Code.gs:L71, L175, L187`):
  - On **Subjects**: `MaxMarks`, `PassMarks`, `SubjectType` (`theory/practical/both/oral/project`), `TheoryMaxMarks`, `PracticalMaxMarks`, `TheoryPassMarks`, `PracticalPassMarks`, `IsOptional`, `SubjectGroup`, `SubjectCategory`, and the **3 Marksheet Calculation Checkboxes**: `IncludeInTotal`, `IncludeInPercentage`, `IncludeInResult`! (New ERP only has `has_practical` on `subjects` and stores marks bounds on `exam_schedules`).
  - On **Exams**: `Term`, `AssessmentType`, `ExamCode`, `WeightagePercent`, `GradingScheme`, `CurriculumStage`, `ExamDuration`, `ResultsLockedDate`, `PassMarksOverride`, `ReportCardGenerated`, `NextExamID`, `ApplicableSections`, `PassingPercentageRequired`.
  - On **Marks**: `InternalMarks`, `ExternalMarks`, `GradePoints (0-10)`, `AttemptNumber (1-3)`, `Status`, **Moderation Audit** (`IsModerated`, `ModeratedBy`, `ModerationDate`, `OriginalMarks`, `Comments`), explicit stored `Rank` (`computeMarkRanks`, `Code.gs:L6774`).
  - **Unpublish Exam** (`unpublishExam`, `Code.gs:L6439`) + **Exam Toppers Modal** (`getExamToppers`, `L16241` — top N with medals + PDF certificates!) + **Grade Distribution Modal** (`getExamDistribution`, `L16346`) + **Class Teacher Exam Overview** (`getClassTeacherExamOverview`, `L19102`).
  - **Hall Ticket Customizer Settings Modal** (`getHallTicketSettings` / `saveHallTicketSettings`, `Code.gs:L10038-L10093`, `index.html:L28844`): custom header/ribbon/border colors, tagline, font family, show/hide Photo/FatherName/DOB/RollNo/ScholarNo/AdmNo/QR, editable instructions text!
  - **Hall Tickets Actual Student Photo + QR Code + Scholar No + 4-Per-Page (2×2) Layout** (`index.html:L27772-L28401`). New ERP (`PrintableHallTicketsView.tsx`) renders a blank "Affix Passport Photo" box, NO QR code, NO Scholar No, and only **2 cards per A4** portrait.

### B6. Classes, Subjects & Teacher Assignments (`/dashboard/classes`, `/dashboard/subjects`, `/dashboard/teachers`)
- **Classes missing fields** (`Code.gs:L62`): `AcademicYear` per class row, `GradeLevel`, `ClassCode`, `CurriculumStage`, `MediumOfInstruction`, `SubjectStream`, `MaxCapacity` (drives capacity occupancy heatmap!), `Building`, `AssistantTeacherID`, `Shift` (`morning|afternoon|evening|full_day`).
- **Classes missing actions** (`index.html:L10397, L10556`): **Class Today's Timetable Modal** (`ClassTodayTimetableModal`) and **Email Classes Report** button (`emailClassesReport`).
- **Teacher Assignments missing fields** (`Code.gs:L77`): `PeriodsPerWeek` (int 0..40) on assignment; Teacher **Today's Schedule**, **Assignments List**, and **Recent Logbook** drill-down modals from Teachers table (`index.html:L8200-L8502`).

### B7. Timetable & Live Grid (`/dashboard/timetable`)
- **Missing Master Wing Config** (`Code.gs:L20066-L20187`, `index.html:L33062`): separate **Senior Wing (6th–12th)** vs **Junior Wing (Nursery–5th)** configs with prayer timing, lunch slot after period N, `maxLecturesPerTeacher` (mandatory 1 Rest/Free lecture rule), Roman period labels, `effectiveFrom` date.
- **Missing Actions in Master Matrix** (`index.html:L32384-L32428`):
  - **Sync Class Teachers → Period 1** (`syncClassTeacherPeriodOne`, `Code.gs:L20252`)
  - **Teacher Spotlight Highlight** (click teacher to highlight all their slots across the matrix)
  - **Share Master Timetable to Teachers WhatsApp Group** (`handleShareWhatsApp`, `index.html:L32102`)
  - **DayType Bell Schedules** (`regular | saturday | half_day | exam` in `PERIOD_HEADERS`, `Code.gs:L295`)
  - **Online/Hybrid Mode & Meeting Link** (`Mode`, `MeetingLink` in `TIMETABLE_HEADERS`, `Code.gs:L313`) + **Term** (`full_year/term_1/term_2/term_3`) + **Copy Timetable between Classes** (`copyTimetable`, `Code.gs:L10962`; new ERP only has `copy-day`).
  - **Live School Clock Widget** (`getLiveSchoolClockStatus`, `Code.gs:L20785`, `index.html:L5043`) + **"Now" widget** (`TimetableNowWidget`, `index.html:L31379`). *(New ERP has `LivePeriodGrid` on Dashboard, check if wing-aware with prayer/lunch countdown.)*

### B8. TC & Certificates (`/dashboard/tc`)
- **Missing TC Fields** (`Code.gs:L105`, `index.html:L36579-L36605`):
  - `BookNo`, `SrNo`, `ScholarNo`, `Gender`, `Nationality`, `Religion`, `Category`, `Caste`, `PenNo`, `ApaarID`, `SamagraID`, `AadhaarNumber`, `LastAttendanceDate`
  - **4 Structured Discontinuation Categories** (`index.html:L36389-L36392`): `1. Absent of Many Days`, `2. Left School With T.C`, `3. Left School Without T.C`, `4. Other Reason` (new ERP only has free-text `reason_for_leaving`!).
  - **Date of Birth in Words** (`dobToWords`, `index.html:L36585`) on official TC printout.
  - **Verification QR Code** on TC printout (`index.html:L36442`).
  - **Edit Issued TC** (`updateStudentTc`, `Code.gs:L18628`), **Hard-delete TC** (`deleteStudentTc`, `L18703`), and explicit **"Reinstate Discontinued Student"** button (`reinstateDiscontinuedStudent`, `L18665` — new ERP only reinstates as a side-effect of *cancelling* a TC via `/api/school/tc/[id]/cancel`!).
- *(Note: New ERP **adds** Bonafide & Character Certificate types, which legacy lacked!)*

### B9. ID Card Studio (`/dashboard/id-cards`)
- **Missing Studio Controls vs Legacy** (`Code.gs:L18144-L18189`, `index.html:L26800-L27193`):
  - Custom **Background Image URL / Upload** (`bgImageUrl`)
  - **Watermark Opacity slider** (`watermarkOpacity`, e.g., `0.14`)
  - Individual font size sliders: **`schoolNameFontSize`**, **`studentNameFontSize`**, **`fieldFontSize`**
  - **`showScholarNo`** toggle (uses missing `ScholarNo` field)
  - Separate **`titleColor`/`titleBg`** and **`footerTextColor`** pickers
  - *(Note: Legacy lacked 6-cards/page option; new ERP supports 6/8/10 cards per page and built-in QR + photo compression!)*

### B10. Dashboard & Analytics (`/dashboard`)
- **Missing Legacy 4-Tab Executive Command Center Widgets** (`index.html:L5352-L6320`, `Code.gs:L15145-L16052`):
  - **Interactive "Absent Today" Modal** (`AbsentTodayModal`, `index.html:L4652`) with class-grouped absent list + **Print A4** + open class attendance.
  - **Interactive "Unmarked Classes" Modal** (`UnmarkedClassesModal`, `index.html:L4948`) with **1-click WhatsApp Reminder to Class Teacher**.
  - **Today's Birthdays Card (Students + Staff)** with **1-click WhatsApp Birthday Wish** (`buildBirthdayWaUrl`, `index.html:L6041-L6068`).
  - **Class Capacity & Seat Occupancy Heatmap** (`classCapacity`, `index.html:L6170`).
  - **Discipline Incident Severity Chart** (`index.html:L6190`) & **Today's Substitutes & PTM Slots Card** (`L6194`).
  - **Finance Tab Charts:** 6-Month Income vs Expense Cashflow (`L6020`), Last 30-Day Fee Collection (`L6216`), Payment Mode Mix Pie (`L6220`), Class-Wise Collected vs Pending Due (`L6226`), **Top 10 Pending Fee Defaulters table with WhatsApp Remind button** (`L6231-L6261`).
  - **Academics Tab Charts:** Published Exams Grade Distribution (`L6280`), Class-Wise Pass % (`L6284`), TC & Discontinuation Reasons Breakdown (`L6292`), Admissions Pipeline Funnel (`L6296`).
  - **Live Alert Badges for:** Pending Admissions, Unverified Documents, Low Stock + Stale Helpdesk SLA (`L5913-L5925`).
  - **Upcoming School Calendar Events & Live Activity Audit Feed** on Overview (`L6077-L6097`).
  - **Live Sidebar Notification Badges** (`computeSidebarBadges`, `Code.gs:L14116-L14223`) — red/orange/blue/teal/purple pulsing counters on Helpdesk, Complaints, Discipline, PTM, Notices, Fees, Substitutes.

### B11. Daily Ops & Student Life Modules
| Module (New ERP Route) | Missing Legacy Sub-Features, Fields & Buttons |
|---|---|
| **Notices** (`/dashboard/notices`) | `NoticeType` (9 enums), `NoticeDate`, `ExpiryDate`, `AttachmentURL`, `AcknowledgmentRequired` (read-receipt flag), official Ref No (`NEPS/NOT/<session>/<id>`), **Official A4 Notice PDF with QR** (`generateOfficialNoticePdf`, `index.html:L28999`). |
| **Calendar** (`/dashboard/calendar`) | `IsHoliday` flag (blocking attendance!), `IsRecurring` (annual repeat), `Color` hex picker, `TargetClassID` (`class_specific` audience). |
| **Lesson Plans** (`/dashboard/lesson-plans`) | `TeachingMethods`, `Resources`, `AssessmentPlan`, **`ReviewedBy` + `ReviewStatus`** (`pending|approved|rework|na` HOD/Coordinator approval workflow, `Code.gs:L272`). |
| **Teaching Logbook** (`/dashboard/logbook`) | `HomeworkDueDate`, **`StudentsPresent`** integer correlation against attendance (`Code.gs:L279`). |
| **PTM Scheduler** (`/dashboard/ptm`) | `Mode` (`in_person|online|hybrid`), `MeetingLink`, `ParentAgenda`, **`ParentRating` (1–5)**, parent self-booking (`bookPtmSlot`), `TeacherMinutes` & `ActionItems`, teacher own-slots view (`getMyPtmSlots`). |
| **Substitutes** (`/dashboard/substitutes`) | `LeaveDocumentURL` (medical cert/leave proof), per-period allocation status (`pending|confirmed|missed`), `AllocatedCount`/`PendingCount`, teacher "My Substitute Assignments" view (`getMySubstituteAssignments`). |
| **Student Life: Discipline** (`/dashboard/student-life`) | `Location` (`classroom/canteen/bus/playground/lab/library`), `WitnessNames` (CSV), **Parent Notified toggle button** (`toggleDisciplineParentNotified`, `Code.gs:L16098`), Student Discipline History modal (`L16058`). |
| **Student Life: Conduct** (`/dashboard/student-life`) | **4 Sub-Grades** (`PunctualityGrade`, `BehaviorGrade`, `TeamworkGrade`, `LeadershipGrade`, `Code.gs:L237`), `EvaluationPeriod`, `PeriodLabel`, unique per student+period+year. |
| **Student Life: Activities** (`/dashboard/student-life`) | **`CoachTeacherID`** (mentor teacher FK), **`CertificateURL`** (`Code.gs:L244`). |
| **Daily Accounts** (`/dashboard/accounts`) | Hard/soft delete & edit manual transaction (`updateTransaction`, `deleteTransaction`, `Code.gs:L4574-L4627`), `DD` payment mode, `getAccountTodaySummary` card (`L4628`). *(New ERP uses audit-safe cancel instead of delete.)* |
| **Support: Complaints** (`/dashboard/support`) | **`IsAnonymous`** (safeguarding toggle hiding submitter), `AttachmentURL`, `AssignedTo` staff FK (`Code.gs:L251`). |
| **Support: Helpdesk** (`/dashboard/support`) | **Auto SLA `DueBy`** (`urgent=4h`, `high=24h`, `medium=48h`, `low=72h` via `helpdeskSlaHours`, `Code.gs:L9000`), `RelatedStudentID`, `AssignedTo` staff FK, stale-SLA alert counter. |
| **Documents Vault** (`/dashboard/documents`) | **Verification workflow** (`verifyDocument`, `IsVerified`, `VerifiedBy`), **`ExpiryDate`** (passport/visa/cert reminders), **`DocumentNumber`**, `MimeType`, Google Drive folder upload helper (`uploadDocumentToDrive`, `Code.gs:L387`). |
| **Assets & Inventory** (`/dashboard/inventory`) | Assets: **`DepreciationRate`** (% p.a.), **`CurrentValue`** (written-down value), `PhotoURL`, `AssignedTo` user FK (`Code.gs:L359`). Maintenance: **`UnderWarranty`**, **`WarrantyClaimRef`**, `ReceiptURL`, `PerformedBy` (`L366`). Stock: **`ExpiryDate`** (consumables), **`MinimumStock`** (hard floor separate from `ReorderLevel`), `ReorderQuantity`, `Vendor`, `getReorderAlerts` (`L13926`). Stock Txn: **`ApprovedBy`** (2nd signature for high-value issue, `L380`). |
| **School Settings & Profile** (`/dashboard/settings`) | `SchoolShortName`, `SchoolWebsite`, `UdiseCode`, `AdminName`/`AdminEmail`, `Currency`, `TimeZone`, `AboutText`, `WorkingDays` (CSV driving attendance % & timetable), `AcademicYearStartDate`/`EndDate` (`Code.gs:L303`). Also separate **"My Account"** profile page (`getMyAccount`/`updateMyAccount`, `uploadProfileImage`, `Code.gs:L1812-L1876`, `L9671`) and `repairAllDatesToISO` maintenance utility (`L2392`). |

---

## C. Missing Printables, Slips, Registers & Exports

| # | Legacy Printable / Export | Legacy Location | New ERP Status |
|---|---|---|---|
| C1 | **Official Digital Fee Slip PDF (QR + Old/Current Breakdown + FIFO + Drive Archive)** | `_efGenerateAndArchiveReceiptPdf` (`Code.gs:L23357`) | **Partial.** New ERP has A4 (Parent+Office) + Thermal 80mm print view, **no QR code, no Old vs Current FIFO breakdown, no Cash+Online split display, no Physical Slip No, no archived PDF download link**. |
| C2 | **Targeted Fee Defaulter Call Sheet (A4 PDF)** | `exportDefaultersPdf` (`index.html:L6573-L6610`) | **Missing PDF** (new ERP exports raw `.xlsx` only via `/api/school/reports/export?report=fee_defaulters`). |
| C3 | **Single-Class Official Landscape Marksheet PDF (Ink-Saving + Big Branding)** | `buildClassMarksheetPdfSection` & `ExamClassMarksheetModal` (`index.html:L18944, L19384`, `Code.gs:L16484`) | **Missing PDF/Print.** New ERP has on-screen Broadsheet + `.xlsx` export, **no A4 Landscape printable Class Marksheet sheet**. |
| C4 | **Combined All-Classes Marksheets (Single Multi-Page A4 Landscape PDF by Exam Type)** | `BulkExamTypeMarksheetModal` (`index.html:L19822`), `getBulkExamClassMarksheets` (`Code.gs:L24433`) | **Missing entirely.** |
| C5 | **Top 3 Achievement / Merit Certificates (3-Page A4 Landscape Decorative PDF)** | `handleDownloadTop3Certificates` (`index.html:L17846-L18298`), `buildCertificateBackground` (`L17538`), `getExamToppers` (`Code.gs:L16241`) | **Missing entirely.** |
| C6 | **4-Per-Page (2×2) Compact Hall Ticket PDF + Student Photo + QR + Custom Colors** | `buildCompactHallTicketCard` & `buildSingleHallTicketBlock` (`index.html:L27518, L27774`) | **Partial.** New ERP only has **2-per-page A4** without actual photo, QR, Scholar No, or custom styling/instructions. |
| C7 | **Official A4 Notice / Circular PDF (Unicode/Hindi + Ref No + QR)** | `generateOfficialNoticePdf` (`index.html:L28999`) | **Missing.** New ERP only has Copy + WhatsApp share buttons on notices. |
| C8 | **Official A4 Transfer Certificate w/ QR, Gov IDs (PEN/APAAR/Samagra/Aadhaar), DOB-in-Words & Discontinuation Category** | `generateOfficialTcPdf` (`index.html:L36395`) | **Partial.** New ERP has A4 TC/Bonafide/Character print, **missing QR code, PEN/APAAR/Samagra/Aadhaar row, Caste/Religion/Nationality, Last Attendance Date, DOB-in-Words, Book No/Sr No, Discontinuation Category**. |
| C9 | **A4 Landscape Master Timetable Matrix Print + PDF + Teachers WhatsApp Group Share** | `handlePrintHorizontalA4` / `handleDownloadPdf` / `handleShareWhatsApp` (`index.html:L32102-L32403`) | **Missing.** New ERP `TimetableWorkspace` has no dedicated A4 landscape print/PDF/WhatsApp group share button. |
| C10 | **Absent Today Class-Wise A4 Print Sheet** | `AbsentTodayModal` (`index.html:L4780-L4823`) | **Missing.** |
| C11 | **Daily Hindi Attendance Report (WhatsApp Group Share + Copy Message)** | `students_attendance.html:L900-L1060` | **Missing.** |
| C12 | **Single-Student A4 Marksheet w/ QR Code (from Student Drawer & Teacher App)** | `StudentResultsModal` (`index.html:L14574-L15410`), `generateStudentReportCardPdfLink` (`Code.gs:L19497`) | **Partial.** New ERP prints clean A4 Report Card from `/dashboard/exams/report-card`, **missing QR verification code, Teacher-App PDF link generation, and quick-launch from Student Drawer**. |
| C13 | **4 Missing Reports in Reports Hub** | `REPORTS` (`index.html:L9798-L9833`): `income_expense`, `staff_list`, `admissions_report`, `activity_log` | **Missing** from `/dashboard/reports` (`src/app/api/school/reports/export/route.ts` only has 7: `students`, `fee_collection`, `fee_defaulters`, `attendance_summary`, `exam_results`, `cashbook`, `tc_records`). |
| C14 | **Per-Table Universal CSV / PDF / Print Buttons Across 34 DataTables Views** | `dtPdfButton` + `buttons: ['csv', 'pdf', 'print']` (`index.html:L3810` + 33 tables incl. Assets, Stock, PTM, Substitutes, Discipline, Conduct, Complaints, Helpdesk, Lesson Plans, Logbook, Notices, Calendar, Parents, TC Register, Classes, Subjects, Teachers, Users) | **Missing** on individual workspace tables (exports centralized only to 7 reports in `/dashboard/reports` + broadsheet + accounts). |
| C15 | **Email Fee Receipt & Email Classes Report** | `emailFeeReceipt` (`Code.gs:L16124`), `emailClassesReport` (`Code.gs:L2248`) | **Missing** (no SMTP/Resend email dispatcher in new ERP). |
| C16 | **ID Card Back/Print Customization (Bg Image, Watermark Opacity, Font Sliders, Scholar No)** | `IdCardsView` (`index.html:L26664-L27193`) | **Partial** (printable sheet exists for 6/8/10 per A4 with QR & photo, missing those layout sliders & bg image). |

---

## D. Business Logic / Formula Differences

| # | Area | Legacy Formula / Rule (Exact Source) | New ERP Formula / Rule (Exact Source) | Impact / Risk |
|---|---|---|---|---|
| D1 | **Exam Grade Scale (3-Way Mismatch!)** | **`Code.gs:L733-L745` (`computeGrade`):** 7-grade (`A+ ≥90`, `A ≥80`, `B+ ≥70`, `B ≥60`, `C ≥50`, `D ≥40`, `F <40`, `AB`).<br>**`teachers_marks.html:L1216-L1228`:** Same 7-grade **except `D ≥33%`!** | **`src/lib/exams/grading.ts:L18-L29`:** CBSE/MP-Board 8-point (`A1 ≥91`, `A2 ≥81`, `B1 ≥71`, `B2 ≥61`, `C1 ≥51`, `C2 ≥41`, `D ≥33`, `E <33`). | **High.** Same student gets different letter grade (`B+` vs `B1`, `F` vs `D` at 35%) depending on legacy backend, legacy marks page, or new ERP. Standardize on school-configurable grading scheme! |
| D2 | **Exam Pass/Fail & Overall Result Semantics** | **`Code.gs:L16682-L16722` (`getExamClassMarksheet`):** Honors 3 per-subject checkboxes (`includeInTotal`, `includeInPercentage`, `includeInResult`). Per-subject pass = `subMax * 0.33` (or `PassMarks` with `0.01` tolerance). Overall **PASS** requires `pct >= passingPct && failedResultSubjects === 0`. If absent in a result subject → **`INCOMPLETE`** (not FAIL). | **`src/app/api/school/exams/results/route.ts:L320-L333`:** Every scheduled subject counts equally toward total, %, and result. Uses `exam_schedules.passing_marks` per paper. If any paper unentered → `PENDING`. If absent or failed any paper → **`FAIL`** (no `INCOMPLETE`, no overall `passingPct` threshold, no excluded/co-scholastic subjects). | **High.** Co-scholastic/optional subjects (like GK, Drawing, Moral Science) will skew student % and fail students in new ERP unless `include_in_total/pct/result` flags are added. |
| D3 | **Exam Ranking & Tie-Breaker** | **`Code.gs:L16737-L16745` (`getExamClassMarksheet`):** Standard competition rank (`1, 2, 2, 4`) sorted by **`Total` descending**, includes ALL non-absent students (even failed!).<br>**`Code.gs:L16317-L16321` (`getExamToppers`):** Dense-free sequential rank (`1, 2, 3...`) sorted by `Percentage` desc, ignores ties! | **`src/app/api/school/exams/results/route.ts:L357-L379`:** Standard competition rank (`1, 2, 2, 4`) sorted by **`percentage` desc then `totalObtained` desc**, **strictly among `PASS` students only**. | **Medium.** Failed students no longer receive ranks; ties are consistently shared (`1, 2, 2, 4`). |
| D4 | **Attendance % Formula (`half_day` Weighting!)** | **`Code.gs:L5170` (`getAttendanceSummaryReport`):** `(present + late + half_day) / total` (**counts `half_day` as 1.0!**).<br>**`Code.gs:L14072` (`getStudentAttendanceReport`):** `(present + late + 0.5 * half_day) / total` (**counts `half_day` as 0.5!**). | **`src/lib/attendance/format.ts:L37-L44`:** `(present + late + 0.5 * half_day) / markedDays` (**consistently 0.5** across register, report card, export & dashboard). | **Low–Medium.** New ERP fixes legacy's internal inconsistency by always weighting `half_day` as `0.5`. |
| D5 | **Fee Payment Allocation (Family FIFO vs Per-Due Itemized)** | **`Code.gs:L23175-L23195, L23861-L23866` (`syncAllFamilyFeeLedgers`, `recordEnterpriseFeeReceipt`):** Family-level **FIFO**: `OldFeesCleared = min(OldFeesArrears, TotalPaid)`, `CurrentFeesCleared = max(0, TotalPaid - OldFeesCleared)`. One receipt covers **ALL linked siblings** (`StudentScope: 'ALL_SIBLINGS'`). | **`master_schema.sql:L320-L390` (`collect_fee_payment` RPC):** Per-student, **explicitly itemized** by `due_id` (`student_fee_dues`). Cannot pay multiple siblings or auto-FIFO arrears-first in a single receipt. | **High.** Operational mismatch for schools using family-wise lump-sum slips. |
| D6 | **Multi-Child (3rd/4th Child) 100% Automatic Fee Waiver** | **`Code.gs:L23078-L23139`:** For any family with **≥ 3 active children** (non-legacy/new session), automatically identifies the **smallest-class child** (`Nursery=-3 ... 12th=12`, tie-break lowest fee) and creates a **100% fee waiver** row in `Fee_Concessions`. | **Not implemented.** `fee_concessions` in new ERP are strictly manual per-student `fixed` or `percentage` rules (`src/lib/fees/calc.ts`). | **High (Revenue/Billing).** Must manually add concessions or implement an opt-in School Settings policy toggle for 3rd-child waiver. |
| D7 | **Conditional Admission Fee via `PreviousSchool`** | **`Code.gs:L22536-L22603, L22668-L22687` (`_efHasPreviousSchool`, `_efGetClassAnnualFeeMap`):** `admission` fee is charged **ONLY** if `Students.PreviousSchool` is filled (ignoring `na/nil/none/same/self/-`). Existing students pay `annual` only (fallback `tuition`). Monthly fees `< ₹2,500` are multiplied `× 12`. | **`src/app/api/school/fees/dues/generate/route.ts`:** Applies every active `fee_structures` row uniformly to every enrolled student in that class for the selected `billing_period`. No `previous_school` gate and no `<2500 → ×12` heuristic. | **High.** New ERP avoids fragile `<2500` guessing, but lacks the "New Admission Only" fee trigger! |
| D8 | **Concession Formula & Deduplication** | **`Code.gs:L22877-L22958` (`_efUpsertSingleConcessionsForYear`):** Enforces **strictly 1 managed concession row per `(AcademicYear, ParentID)`** to avoid double-discounting. `NetPayable = max(0, OldFees + CurrentYearly - TotalConcession)`. | **`src/lib/fees/calc.ts:L16-L43`:** **Sums ALL active `fee_concessions`** matching `student_id` + (`fee_head_id IS NULL` or exact head), capping at `baseAmount`. `net_amount` is a Postgres `GENERATED ALWAYS` column (`GREATEST(base_amount - concession_amount, 0)`). | **Medium.** Multiple overlapping concessions stack cleanly up to 100%, but there is no uniqueness guard against accidentally entering duplicate waivers. |
| D9 | **Payment Modes, Split Payments & Duplicate Slip Check** | **`Code.gs:L23786-L23841`:** Supports **Cash + Online split** on a single receipt (`Total = Cash + Online`) + **Physical Slip No** unique check across valid slips + skipped-slip sequence checker. | **`src/app/api/school/fees/collect/route.ts:L35, L52`:** **Single `payment_mode`** per receipt (`cash | upi | bank_transfer | cheque | card | online`). No `physical_slip_no` field or gap checker. | **High.** Cash+UPI split payments currently require issuing 2 separate receipts. |
| D10 | **Fee Recovery Status Tiers & Rounding Tolerance** | **`Code.gs:L22524-L22535` (`_efComputeRecoveryStatus`):** `Cleared (100%)` if `totalPaid >= netPayable - 0.5` (**₹0.50 tolerance**), `On Track (50-99%)`, `Low (<50%)`, `Zero Paid (0%)`. | **`master_schema.sql:L376`:** Exact `v_new_paid >= v_new_paid` / `v_due.net_amount` (`unpaid | partial | paid | waived`), **zero tolerance** (₹0.50 short stays `partial`). | **Low.** |
| D11 | **Receipt Numbering & Fee Cancellation vs Refund** | **Legacy Enterprise:** `NEPS-<YY><YY>-NNNN` (`Code.gs:L23823`). Cancel only by `admin`, marks `'Cancelled'` + reason (`L23952`).<br>**Legacy Old Fees:** `refundPayment` (`L16207`) records partial/full refund; `admin` can override `PaymentStatus`. | **New ERP:** `<receipt_prefix>-<YYYY>-<NNNNN>` (e.g., `REC-2026-00001`, atomic counter `generate_next_receipt_no`, `master_schema.sql:L302`). Both `school_admin` & `accountant` can cancel (audit-safe, reverses dues atomically via `cancel_fee_receipt`). **No partial refund workflow.** | **Low–Medium.** New ERP receipt counter is race-condition-proof; check whether `accountant` should be restricted from cancelling receipts like legacy `admin`-only rule. |
| D12 | **Receipt Fee Balance & Late Fee / Tax** | **Legacy Old Fees (`Code.gs:L7679-L7688`):** `expected = feeAmt + oldDueAmount + lateFee - discount`, `amountDue = max(0, expected - amountPaid)`. `fee_structures` also stores `TaxPercent`. | **New ERP:** `net = GREATEST(base_amount - concession_amount, 0)`. **No `late_fee` or `tax_percent` calculation.** | **Medium** (if school charges late fines or GST). |
| D13 | **Helpdesk SLA Calculation** | **`Code.gs:L9000-L9006`:** Auto-computes `DueBy` ISO timestamp: `urgent=4h`, `high=24h`, `medium=48h`, `low=72h`. | **Not calculated** in new ERP Helpdesk. | **Low.** |
| D14 | **Asset Depreciation Calculation** | **`Code.gs:L12033, L13358`:** Straight-line `CurrentValue = max(0, PurchasePrice * (1 - DepreciationRate * yearsOwned / 100))`. | **Not implemented** (stores `purchase_cost` only). | **Low.** |
| D15 | **Student-Parent Matching Algorithm** | **`Code.gs:L22027-L22120` (`_psScoreParentStudentMatch`):** Weighted multi-signal scoring across Father/Mother/Guardian 10-digit phones, normalized names, role match (`+10`), and address/pin match (`_psAddressesMatch`) + sibling verification (`_psAreConfirmedSiblings`). | **`src/lib/school/families.ts`:** Simple exact lookup on `primary_phone` (10-digit Indian mobile) during admission/import. | **Medium** for messy real-world Indian phone/sibling data imports. |
| D16 | **Role-Based Access Matrix Gaps** | **Legacy (`Code.gs:L460-L917, L3968-L3980, L18426-L18434`):** 6 roles; `clerk` gets stripped student view (no Aadhaar/medical); `teacher` strictly scoped to assigned classes/subjects in marks, attendance, students, notices (`class_specific` only), lesson plans, logbook, discipline; `supervisor` has read-all + write discipline/conduct/substitutes/notices/helpdesk + verify docs. | **New ERP:** 5 roles (`super_admin`, `school_admin`, `teacher`, `accountant`, `staff`); **`staff` exists in DB check constraint** but isn't granularly scoped like `supervisor`/`clerk`; **`accountant`** replaces `clerk` for finance only; **no `student`/`parent` RLS**; **`/api/school/exams/results` and `/api/school/attendance/register` allow any `teacher`** (verify class-scoping on admin routes vs `/api/teacher/**`). | **High.** Worth auditing RLS/route checks if multiple teachers or non-admin clerks use `/dashboard` vs `/teacher`. |
| D17 | **Legacy Duplicate Fee System** | `Code.gs` carries **two parallel fee systems** (`Fee_Structure`+`Fee_Payments`+`Fee_Dues` AND `Family_Fee_Ledger`+`Fee_Transactions`+`Fee_Concessions`). | **New ERP** has **one clean unified relational schema** (`fee_heads` → `fee_structures` → `fee_concessions` → `student_fee_dues` → `fee_transactions` + `fee_transaction_items`). | **Upgrade in New ERP** (just needs family-level payment/FIFO/split features from D5–D9 layered onto the unified schema). |

---

## E. Already Built / Upgraded in New ERP

Compact checklist of legacy modules/capabilities already present—and often significantly upgraded—in the Next.js + Supabase ERP:

- [x] **Multi-Tenancy, Security & SaaS Super Admin** — *Major Upgrade:* `schools`, `academic_sessions`, `school_settings`, Postgres RLS isolation (`get_my_school_id()`, `get_my_role()`), server-only `SUPABASE_SERVICE_ROLE_KEY`, subscription lock guard (`/subscription-locked`), full `/super-admin` console (onboarding, plans, billing renewals, broadcast announcements, password reset).
- [x] **Authentication & Session Management** — *Major Upgrade:* Supabase Auth SSR cookies (`@supabase/ssr`) + middleware guard replacing plain-text spreadsheet passwords & `authenticateUser`.
- [x] **Dashboard Home & Live Period Grid** — Stats KPIs, Red Flags strip, Setup Readiness checklist, 7-day Fee & Attendance Recharts (`DashboardCharts`), `LivePeriodGrid`, IST clock.
- [x] **Classes & Sections CRUD** (`/dashboard/classes`, `/api/school/classes/**`).
- [x] **Subjects CRUD** (`/dashboard/subjects`, `/api/school/subjects/**`) with `has_practical`.
- [x] **Teachers & Teacher Assignments** (`/dashboard/teachers`, `/api/school/teachers/**`, `/api/school/teacher-assignments/**`) + Teacher login account provisioning (`/[id]/login`).
- [x] **Students Directory & Profile Drawer** (`/dashboard/students`) with pagination, status counts, class/status filters, family sibling preview.
- [x] **Student Admission Form w/ Live Sibling Phone Lookup** (`/dashboard/admissions`, `/api/school/families/lookup`).
- [x] **Parents & Guardians Directory** (`/dashboard/parents`, `/api/school/parents/**`) with child list & pending dues readout.
- [x] **Core Fees ERP** (`/dashboard/fees`) — Fee Heads, Fee Structures, Bulk Due Generation (preview + idempotent insert), Custom One-Off Dues, Concessions (auto-recalc unpaid dues), Atomic Payment RPC (`collect_fee_payment`), Atomic Cancellation RPC (`cancel_fee_receipt`), Sequential Receipt Counter, Defaulters List, A4 (Parent + Office) & Thermal 80mm Printable Receipt, Amount-in-Words (`words.ts`), WhatsApp Receipt Share.
- [x] **Daily Accounts Cashbook** (`/dashboard/accounts`) — Auto-synced Fee Receipts + manual Income/Expense entries, Cash vs Bank/UPI balance cards, daily bar chart, cancel entry, Excel export.
- [x] **Attendance Module** (`/dashboard/attendance`) — Daily P/A/L/HD/LV marking, Monthly Attendance Register grid, Staff Attendance tab, individual bilingual Hindi+English absentee WhatsApp alert with `mark-notified` timestamp tracking.
- [x] **Timetable & Bell Schedule** (`/dashboard/timetable`) — Bell periods setup + seed, clash-free Master Matrix, copy-day, Teacher Workload tab.
- [x] **Substitutes Planner** (`/dashboard/substitutes`) — Absent teacher period allocation & free-teacher planner.
- [x] **Exams, Date Sheet, Marks & Results** (`/dashboard/exams`) — Exam CRUD & publish lock, Date Sheet + copy schedule, Theory+Practical marks entry, Class Result Broadsheet w/ competition ranks, `.xlsx` export, Result WhatsApp share, A4 Report Card print, 2-per-A4 Hall Tickets print with fee-status warning.
- [x] **TC & Certificates** (`/dashboard/tc`) — *Upgraded:* Supports **TC + Bonafide + Character** certificates, fee-dues check warning, auto status flip to `tc_issued`, cancel-with-reinstate, A4 print view with `CANCELLED` watermark.
- [x] **WYSIWYG ID Card Studio** (`/dashboard/id-cards`) — *Upgraded:* Students & Teachers tabs, 6/8/10 cards/A4, row gap/height/font/color/field toggles, built-in QR code badge (`QrCodeBadge`), client-side image compression (`compress-image.ts`), print sheet.
- [x] **School Notices** (`/dashboard/notices`) — Audience (`all/teachers/class`), Priority, Pin/Unpin, Copy, WhatsApp share.
- [x] **School Calendar** (`/dashboard/calendar`) — CRUD + seed holidays + automatic exam date overlay.
- [x] **Lesson Plans & Teaching Logbook** (`/dashboard/lesson-plans`, `/dashboard/logbook`) — Daily/weekly plans, logbook + teacher logging compliance summary.
- [x] **PTM Scheduler** (`/dashboard/ptm`) — Slots with auto time-label generator + bookings tracking (booked/attended/no_show/cancelled).
- [x] **Student Life & Conduct** (`/dashboard/student-life`) — Discipline, Conduct, Activities tabs.
- [x] **Document Vault** (`/dashboard/documents`) — Upload & categorize school/circular/student/staff/affiliation documents.
- [x] **Support & Helpdesk** (`/dashboard/support`) — Complaints & Helpdesk tickets CRUD.
- [x] **Assets & Inventory** (`/dashboard/inventory`) — Assets, Maintenance records, Stock Items w/ low-stock flag, Stock In/Out/Adjustment transactions.
- [x] **Reports Hub** (`/dashboard/reports`) — 7 real `.xlsx` Excel exports + print quick links.
- [x] **Audit Logs Viewer** (`/dashboard/logs`) — Filterable tenant-scoped `audit_logs`.
- [x] **Bulk Data Import Wizard** (`/dashboard/import`) — *New Upgrade:* `.xlsx` template download + client-side validation + upsert for Classes, Teachers, Students.
- [x] **School Settings, Appearance & About** (`/dashboard/settings`, `/dashboard/about`) — *Upgraded:* Branding/logo upload, academic sessions CRUD, academic rules, customizable WhatsApp templates with variable chips, Light/Dark theme + Accent presets + UI density, password change.
- [x] **Teacher Mobile PWA** (`/teacher/**`) — *Modern Upgrade:* Home dashboard w/ SVG progress ring & sparklines, Quick Actions, Mon–Sat schedule timeline, Proxy badge, Attendance, Marks, Diary/Plans/Notices, More (My Students Call/WA, Weekly Timetable, Dark Mode, Password), Service Worker + PWA manifest (`/download`).
- [x] **Global Command Palette & Search** (`CommandPalette.tsx`, `/api/school/search`) — *New Upgrade* not in legacy.
