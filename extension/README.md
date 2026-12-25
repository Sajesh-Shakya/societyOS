# Society OS form helper

A small browser add-on for Chrome, Edge and Brave. It types a pack prepared in Society OS into the
form open in your own tab: the Committee Admin Form, an eActivities page, SUMS, or any other web form.

You sign in to the union's site yourself, as you always do. The helper works in that tab, so Society
OS never sees your password, your sign-in codes or your session.

## What it does and does not do

- It types an answer only into a box whose name matches the question exactly, and only when one box
  on the page has that name. Anything else is listed under "Left for you" with the reason.
- It never presses Submit, Save or any other button, and never follows a link.
- It never reads or types a password, and never attaches a file.
- It never overwrites a box that already holds something different.
- It sends nothing anywhere. It has no access to any site until you press its button, and then only
  to the tab in front of you (`activeTab`).
- The pack holds only answers Society OS keeps. Personal details (a CID, a phone number, a named
  person) and files are not in it: you add those on the form.

## Add it to your browser

1. Download this repository (Code, Download ZIP) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**.
3. Press **Load unpacked** and choose the `extension` folder.

## Use it

1. In Society OS, open a form pack and press **Copy for the form helper**.
2. Open the union's form in a tab and sign in if it asks.
3. Press the helper's icon, paste the pack, and press **Fill the form in this tab**.
4. Boxes it typed in get a green outline. Check each one, do the ones left for you, then submit the
   form yourself.

If the form shows more questions after the first fill (a choice that opens a section), press the
button again.

## Limits

It matches questions by the words printed beside each box. It has been checked against the live
Committee Admin Form and against test pages laid out the common ways (labels, tables, option groups).
eActivities and SUMS sit behind the College sign-in and have not been checked: where their wording
differs from the pack, the answer is left for you rather than guessed.
