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

## Limits
- Resume/file uploads can't be automated by extensions; attach manually.
- Yes/No, Male/Female and similar radio or button questions are answered from the "Choice questions" section of the Profile tab. Checkboxes (e.g. "I agree") are never ticked.
- Data is stored unencrypted in this browser only. Don't save passwords or ID/bank numbers.
- Always review the form before submitting.
