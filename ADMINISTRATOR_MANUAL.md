# DUSAD TASKPAD — Administrator Manual (Plain-Language Guide)

**Company:** DUSAD AGROFOOD PVT. LTD.  
**Website:** `https://dusadtaskopad.hardikgautam-2002.workers.dev`  
**Sole Owner / Main Administrator:** `hardikgautam.2002@gmail.com`  
**Languages Supported:** English and Simple Hindi (switch anytime using **`EN | हिंदी`** in the top bar; on mobile phones, open the profile menu).

This manual is written for a **non-technical administrator**. You do **not** need coding knowledge to run daily operations—everything routine is done directly inside the website.

> **Important Safety Rule:** DUSAD TASKPAD never stores or displays employee passwords in plain text. If someone forgets their password, you reset it safely instead of looking up an old password.

---

## 1. How to Log In (and Log Out)
1. Open the website address in Chrome, Edge, or Safari on your computer or phone.
2. Enter your **Employee ID / Email** and **Password**.
3. Click **Sign In**.
4. After login, your home screen matches your role (for example, **Company Dashboard** for Directors/Super Admins, **Department Dashboard** for Department Managers, or **My Dashboard** for Employees).
5. When finished—especially on a shared computer—click your profile icon in the top-right corner and choose **Logout**.

*Tip:* If you enter the wrong password too many times, the system pauses login attempts briefly for safety. Wait 15 minutes and try again, or ask your Super Administrator to reset your password.

---

## 2. How to Add Employees
1. Open the left menu → **Organisation → Employees** (or **Administration → Users** to manage login access).
2. Click **Add Employee**.
3. Fill in the employee's details:
   - Full Name and Employee ID
   - Work Email / Mobile Number
   - **Role** (choose one of the 6 company roles: *Director*, *Super Administrator*, *Department Manager*, *Team Leader*, *Employee*, or *Authorised Reviewer*)
   - **Department** (and Sub-Department, if applicable)
   - Reporting Manager
4. Click **Save**.
5. For login access, open **Administration → Users**, issue a **temporary one-time password or reset link**, and ask the employee to set their own private password when they sign in.

*Safety Tip:* Avoid creating duplicate employee rows. Always search the Employee list first before adding someone new.

---

## 3. How to Edit Employees
1. Open **Organisation → Employees**.
2. Use the search box or Department filter to find the employee.
3. Click **Edit** next to their name.
4. Update their title, department transfer, reporting manager, contact details, or active status.
5. Click **Save**.
6. All department transfers and major changes are saved automatically in **Activity → Audit History** so past work history stays intact.

*Do not delete employees who have past tasks.* Set their status to **Inactive / Archived** instead so old reports and approvals remain accurate.

---

## 4. How to Reset Passwords
1. Open **Administration → Users**.
2. Search for the employee by name, Employee ID, or email.
3. Click **Reset Password**.
4. Confirm the reset action. The website never shows the old password—it sends a secure reset / forces a new password on next sign-in.
5. Tell the employee to sign in, choose a strong new password, and never share it over WhatsApp or email.
6. If an employee leaves the company, open **Administration → Users** and mark their account **Inactive / Disabled** immediately.

*Who can reset whom?* Only the **Super Administrator** (`hardikgautam.2002@gmail.com` or an explicitly appointed Super Admin) can modify other Super Admin accounts.

---

## 5. How to Manage Departments (Add & Restrict Only)
DUSAD TASKPAD protects company history across all **32 departments** (30 master departments plus 2 retained legacy entries).

1. Open **Organisation → Departments**.
2. **To add a new department:** Click **Add Department**, type the department name, and save.
3. **To add a sub-department:** Open a parent department and click **Add Sub-Department**.
4. **To stop using an old department:** Click **Restrict** (instead of Delete).
   - Restricted departments stay visible in **historical reports and old tasks**.
   - Restricted departments are hidden from **Create Task** so no new tasks are assigned to them by mistake.

---

## 6. How to Manage Permissions
1. Open **Administration → Roles** to review what each of the 6 roles is meant to do.
2. Open **Administration → Permissions** to adjust module-level or department-level access rules.
3. Always follow the **minimum-access rule**: give ordinary employees access only to their own tasks and department work—never private administrative records, password tools, or audit logs.
4. Click **Save** after making any permission change.
5. You can review who changed any permission later under **Activity → Audit History**.

---

## 7. How to Create Tasks
1. Click **Tasks → Create Task** (or the quick **`+`** button in the top bar).
2. Fill in the required fields:
   - **Title** (clear, short action name)
   - **Detailed Instructions** *(required)*
   - **Department**, **Priority**, and **Category** (*Daily*, *Weekly*, *Monthly*, or *Other*)
   - **Start Date** and **Due Date**
   - **Checklist items** (optional step-by-step subtasks—type an item and click **Add Item**)
3. If you stop halfway, your work is saved as a draft automatically so you won't lose it.
4. Click **Create Task** to publish it.

---

## 8. How to Assign Tasks
1. While creating or editing a task, select the **Primary Assignee** (and optional additional assignees if the task involves a team).
2. Choose the **Reviewer / Approver** who will check the finished work.
3. Click **Save / Create Task**.
4. The assigned employee will see the task under **Tasks → My Tasks** and receive an in-app notification under **Communication → Notifications**.
5. To reassign work later, open the task in **Tasks → Task Details** and update the assignee—the change is recorded automatically in **Task History**.

---

## 9. How to Approve, Return, or Close Tasks
1. Open **Approvals → Pending Approvals** (or **Approvals → My Reviews**).
2. Click a submitted task to review its checklist, employee notes, and uploaded attachments.
3. Choose the exact outcome that matches the work:
   - **Approve (Completed):** Work is finished satisfactorily.
   - **Return (Changes Requested):** Work needs corrections. Enter a clear reason so the employee knows what to fix and resubmit.
   - **Closed But Incomplete:** Use this **only** when work is stopped permanently without being finished. Enter a clear closure reason.
     - *Important rule:* **Closed But Incomplete** is tracked separately from **Completed** and **On Hold** across every dashboard, summary, and report so performance numbers stay honest.
4. View past decisions anytime in **Approvals → Approval History** or **Approvals → Closed But Incomplete Tasks**.

---

## 10. How to Generate Reports & Use Custom Dates
1. Open **Reports** and choose a report:
   - **Task Reports**
   - **Employee Reports**
   - **Department Reports**
   - **Overdue Reports**
   - **Approval Reports**
2. Filter by **Department**, **Employee**, **Status**, or **Priority**. *(Switching departments automatically clears any employee selection that no longer belongs to that department.)*
3. Choose a date filter:
   - **Daily**, **Weekly**, **Monthly**, or
   - **Custom Dates** — pick one or more date ranges **or** multiple individual dates.
4. Export using the buttons on the screen:
   - **CSV** (lightweight spreadsheet)
   - **Excel (.xlsx)** (formatted spreadsheet; formula-injection protected)
   - **PDF / Print** (includes your selected **Custom Dates** filter clearly in the printed header)

---

## 11. How to Upload Documents
1. Open a task → **Task Details**, or go to **Documents → Task Attachments**.
2. Click **Upload Document** and select the file from your computer or phone.
3. Only approved business file types (PDF, Office documents, images, plain text, etc.) are accepted, within the file-size limit (25 MB per file).
4. Once uploaded, authorised team members and reviewers can open or download the file safely right from the task.
5. For reference links (such as policies or shared company files), use **Documents → Linked Documents**.

---

## 12. How to Manage Google Drive Files
1. Company attachments are organised in your **company-owned Google Drive root folder** (configured by your developer/owner—never in a personal staff account).
2. In **Documents → Task Attachments**, you can check whether a file is stored in **Google Drive** or kept safely in legacy storage during migration.
3. Click the Drive link icon to open an authorised file directly in Google Drive (opens safely in a new tab).
4. **Do not rename or permanently delete task attachment folders directly inside Google Drive**—always manage task files through DUSAD TASKPAD so links stay accurate and deletions remain recoverable.

*Note:* Older historical attachments from the original Supabase storage stay safely preserved until migration verification is complete.

---

## 13. How to Check Google Sheets Synchronisation
1. Open **Administration → System Settings** and look for the **Google Sheets Register** panel.
2. Check the **Last Sync Status** and **Last Synced Time**.
3. The Google Sheet stores **only non-secret summary columns** (no passwords or private keys—Option A security).
4. **Golden Rule:** Deleting a row inside Google Sheets will **never** automatically erase the employee or task inside DUSAD TASKPAD. Always make authoritative changes inside the website.
5. If a sync warning appears, note the message and check whether the company Google account (`hardikgautam.2002@gmail.com`) is connected and authorised. *(Email/Gmail notifications remain paused until the owner finishes switching Google accounts.)*

---

## 14. How to Recover Accidentally Deleted Information
1. **Departments:** Departments can never be permanently deleted—only **Restricted**. Open **Organisation → Departments** to re-enable a restricted department.
2. **Employees:** Inactive/archived employees retain all historical tasks. Open **Organisation → Employees**, show inactive records, and re-activate the employee.
3. **Tasks & Attachments:**
   - Check **Approvals → Closed But Incomplete Tasks** or filter by status if a task seems "missing".
   - Check **Activity → Task History** and **Activity → Audit History** to see who changed or closed an item and when.
   - If a file was deleted inside Google Drive, check **Google Drive → Trash** (within 30 days) before permanent removal.
4. **Major accidental changes:** Stop editing immediately and ask the technical support contact to restore from the latest verified backup (see Section 15 and `BACKUP_AND_RECOVERY_GUIDE.md`).

---

## 15. How to Manage Backups
1. Open **System → Backup Status** and **System → Data Status** to check data health and backup timestamps.
2. Click **Download Backup** (JSON export) to save a local snapshot before making large updates (for example, bulk employee changes or permission updates).
3. Store backup copies in **two safe places**:
   - A private, **company-owned Google Drive backup folder**, and
   - An encrypted offline company computer or hard drive.
4. **Never** email backups, passwords, or secret keys over chat or WhatsApp.
5. To restore a backup file, use the restore upload box in **System → Backup Status** (the system automatically rejects broken or invalid files so good data is never overwritten).

---

## 16. How to Troubleshoot Common Problems

| Problem | What to Try First |
| --- | --- |
| **Cannot log in / wrong password** | Check caps lock and Employee ID spelling. After too many attempts, wait 15 minutes or ask the Super Admin to reset your password in **Administration → Users**. |
| **Missing menu item or button** | Your current role may not have access. Ask the Super Admin to check **Administration → Permissions**. |
| **Screen looks old or stuck after an update** | Refresh the browser page (`Ctrl + R` / pull down on mobile). If needed, log out and log back in. |
| **Task "disappeared"** | Clear all filters (Department, Status, Priority, Date Range) and search by Task ID (e.g., `TSK-121`). Also check **Closed But Incomplete Tasks**. |
| **Report looks empty or wrong dates** | Check if a **Custom Dates** filter or **Department** filter is still active; click **Clear Filters**. |
| **File upload fails** | Check file size (max 25 MB) and file type. Only standard business files are allowed. |
| **Hindi text looks confusing** | Click **`EN | हिंदी`** in the top bar anytime to switch between English and simple Hindi. |
| **Google Sheets / Gmail not sending** | Gmail notifications are paused until the owner completes the Google account switch to `hardikgautam.2002@gmail.com`. |

---

## 17. How to Contact Technical Support
1. For **routine access issues** (password resets, role updates, department restrictions): contact the **Super Administrator** (`hardikgautam.2002@gmail.com`).
2. For **technical or website outages** (error screens, failed backups, Google Drive/Sheets disconnection, or billing/quota alerts), gather these 4 details before contacting your developer / IT support:
   - What screen you were on (for example, `Reports → Task Reports`)
   - What you clicked just before the problem happened
   - A screenshot of the exact message on screen *(never include passwords!)*
   - Date, approximate time, and whether it happened on desktop or mobile
3. Open **System → Help and Instructions** inside the website for quick in-app reminders anytime.

---

*Related documents: `BACKUP_AND_RECOVERY_GUIDE.md`, `TECHNICAL_HANDOVER_GUIDE.md`, `PHASE19_PRODUCTION_CUTOVER_GATE_REPORT.md`, `PHASE20_FINAL_HANDOVER_REPORT.md`.*
