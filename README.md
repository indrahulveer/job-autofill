# Job Autofill Vault

## Install
1. Unzip this folder.
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped `job-autofill` folder.
4. Pin the extension, open the popup and fill in your details (they save automatically).

## Use
- **Fill this page**: popup button, or press `Alt+Shift+F` (change at `chrome://extensions/shortcuts`).
- **Right-click any text box -> Job Autofill: insert saved value** for fields autofill missed.
- **Custom answers**: add reusable answers with keywords; any form label containing a keyword gets that answer.
- Already-filled fields are skipped unless "Overwrite filled fields" is ticked.
- **Export / Import JSON** to back up or move your data.

- **Work location vs current location:** "Job / Work / Company / Office location" (and a bare "Location" or "City" inside an Experience / Employment section) uses **Work location**. "Preferred location" uses its own field. Only "Current location / city" uses where you live now. A "Location" under Education is left blank.
- **Country, State, Citizenship:** filled in `<select>` lists and in searchable / custom dropdowns (it types, waits for suggestions and clicks the match). Country is filled first so the State list can load. "India" also matches "IN", "Indian" and "India (+91)"; Indian state names match their codes (Karnataka = KA); Bangalore = Bengaluru.

- **Same meaning, different words:** each field knows many wordings (e.g. Mobile No. / Cell / Contact number; Designation / Job title / Most recent title; Date of joining / Earliest start date; Pass out year / Year of graduation). The lists come from the labels used by Greenhouse, Lever, Workday, Ashby, SmartRecruiters, Taleo, LinkedIn / Indeed screening questions and Indian portals (CTC, notice period, relevant experience, father's name, category, CGPA ...).
- **Dropdowns understand numbers and synonyms:** "4" picks "3-5 years", "30 days" picks "1 month", "+91" picks "India (+91)", Male = Man, "Prefer not to say" = "I don't wish to answer", B.Tech = Bachelor's Degree, MBA = Master of Business Administration.
- **Alternate / reference / emergency** emails and phones are never filled with your own.

## Limits
- Resume/file uploads can't be automated by extensions; attach manually.
- Yes/No, Male/Female and similar radio or button questions are answered from the "Choice questions" section of the Profile tab. Checkboxes (e.g. "I agree") are never ticked.
- Data is stored unencrypted in this browser only. Don't save passwords or ID/bank numbers.
- Always review the form before submitting.
