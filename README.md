<p align="center">
  <img src="design/logo/pilcrow-icon.svg" width="112" alt="Pilcrow logo: a pilcrow whose second stroke is a text cursor">
</p>

<h1 align="center">Pilcrow</h1>

<p align="center">
  Edit Markdown files in place on Android.<br>
  Open notes from Google Drive, your phone or any storage in Android’s file picker.
</p>

[Download the latest APK](https://github.com/kleokl7/pilcrow/releases/latest) · [Install on Android](#install) · [Google Drive help](docs/google-drive.md)

## Open a note from Google Drive

**Pilcrow → Open a note → Google Drive → select your `.md` file**

1. Open **Pilcrow** and tap **Open a note**.
2. In Android’s file picker, open the **☰** menu and choose **Google Drive**. If you see
   multiple accounts, choose the one that holds your note.
3. Browse to the folder and tap your Markdown file. Next time, look for it in **Recent notes**.

> **Seeing “No viewer is available for this type of document”?**
> Drive’s **Open with** can send Markdown files straight to Google Docs without offering
> Pilcrow. Dismiss the message and follow the steps above. [More Google Drive help](docs/google-drive.md)

Pilcrow saves edits to the file you picked. Your storage provider handles syncing.
You don’t need to import your notes, move them to a special folder or create a Pilcrow account.

![Home, a formatted note, its outline and source, in the light theme](docs/screenshots/light.png)

## What it does

- **Reopen notes from Home.** Files shared through another app’s **Open with** menu can
  come with temporary access. If a recent note says **No access**, tap it, choose
  **Find it again** and select the same file in Android’s picker.
- **Pin and search recent notes.** Use the menu beside a file to pin it or remove it from the
  list. Pins stay above the last 20 unpinned files. Search by file name or storage location,
  and sort by name or when you last opened a file. Removing an entry keeps the file and its drafts.
- **Start with a template.** The home menu offers a daily note, meeting notes and a checklist.
  Choose where to save the file in Android's picker. Undo removes the template in one step.
- **Jump through a note.** Tap the outline icon beside ¶ to see headings, checklist progress,
  line count and, for shorter notes, word count and estimated reading time. Tap a heading or
  task to go to its line.
- **Choose how to read.** Appearance in either menu offers light, dark and system themes,
  four text sizes and sans or serif body text. Source keeps a monospaced font.
- **Two views of one file.** *Formatted* is editable and hides the Markdown marks until the
  cursor is on them. *Source* shows the raw text. The ¶ button switches between them.
- **Shows HTML, SVG and CSV files too.** An HTML file opens as a web page, an SVG as a
  picture and a CSV as a table. The ¶ button shows the source, which you edit and save like
  any note, with line numbers if you like. Links on a page open in your browser.
  Filter the rows in a CSV preview or tap a column heading to sort. A third tap restores
  file order. Neither action changes the file.
- **Find and replace.** "Find in note" in the More menu opens a bar that goes to the first match as
  you type, counts the matches and steps through them. Match case and Whole word apply both
  to finding text and to replacing one match or all.
- **A bar of formatting buttons above the keyboard,** which appears when you tap in the text and
  scrolls sideways: heading, bold, italic, checkbox, lists, indent, link, quote, code,
  strikethrough, undo and redo. While you only read, the note has the whole screen. With a
  keyboard connected, Ctrl+B, Ctrl+I, Ctrl+E, Ctrl+K and Ctrl+F work too, and Tab moves a
  list item in.
- **Write by hand, inside the note.** The pen on the formatting bar opens a page to write on with a
  pen or a finger. Tap its pen for four thicknesses, and its eraser to take away one stroke or the whole
  page; there is undo and redo. Two fingers scroll the page, and so does one finger once you write with a pen. Done puts the drawing in the note, between your paragraphs. Tap it to edit or
  delete it. It is saved with the note, stroke by stroke, and covered by drafts like typed text.
- **Turn handwriting into text, if you want that.** It is off until you agree to it the first time.
  The text goes under the drawing, and the drawing stays. See
  [Handwriting and Google's ML Kit](#handwriting-and-googles-ml-kit).
- **Opens a note where you left it,** at the same line and with the cursor in the same place.
- **Line numbers, if you want them.** Turn them on in the More menu. They sit in the left margin
  in both views and count lines the way the file does.
- **Understands the Markdown people write in Obsidian.** Headings, lists, task lists,
  tables, quotes, code, links, `[[wikilinks]]` and YAML properties.
- **Leaves the rest of your file alone.** The Markdown you wrote is the file. Pilcrow never
  reformats it, and it keeps the line endings and the byte-order mark the file came with.
  A file that mixes two kinds of line endings is saved with one, and the app tells you.
- **Works hard not to lose text.** Every change goes to a local draft at once and is saved
  to the file two seconds later. Each save is read back to check it arrived. If the file
  changed on another device while you had it open, Pilcrow asks before it writes anything.
  If you keep your version, the other one stays under Recent drafts for a week.
  When you come back to a note that changed elsewhere and you have nothing unsaved, Pilcrow
  loads the new version and tells you.
- **No account, no ads, and no analytics unless you turn handwriting into text.** Your storage
  provider does the syncing, as it already does. The app's own screens load nothing from the
  internet. An HTML page you open may, as it would in a browser: its styles, scripts and pictures.
  The one part that reports anything is Google's ML Kit, which is off until you agree to it.

### Handwriting and Google's ML Kit

Writing by hand needs nothing from Google. Turning it into text does: Pilcrow uses Google's
[ML Kit](https://developers.google.com/ml-kit/vision/digital-ink-recognition) for it. The first time you tap
**Turn into text**, Pilcrow says what follows and asks:

- A language is downloaded from Google once, about 20 MB. After that it works without a connection.
- Your handwriting is read on the phone. The handwriting and the text are not sent to Google.
- ML Kit sends Google usage statistics: the phone model and Android version, the app's name and
  version, an ID for this installation, the language, and speed, sizes and errors of the reading.
- You can turn it off again: **Handwriting language → Turn off** in the note's More menu. That deletes
  the languages, at the latest when Pilcrow next starts. Statistics collected until then may still be sent.

Until you agree, ML Kit is not started. Google documents no switch for the statistics alone, which is
why the whole feature is off by default.

The handwriting is stored in the file as a code block named `handwriting`, with the strokes in a compact
form. Only Pilcrow draws it. Other Markdown apps show a block of letters and digits, and leave the
drawing whole as long as nobody edits that block.

### HTML pages and safety

A web page you open runs its scripts, so Pilcrow keeps it apart from everything else:

- The page comes from an address of its own and runs in a sandbox. It cannot reach Pilcrow's
  screens, your other notes, the files on the phone or the connection to Android that saves
  your notes.
- It cannot move Pilcrow to another page or open anything by itself. A link opens in your
  browser only when you tap it.
- Everything below Pilcrow's bar is the page. Pilcrow itself never asks for a password there.
- A page that hangs, say in an endless loop, is stopped: Pilcrow closes the note and tells you.
- It cannot keep data between visits, and it cannot load files that sit next to it in Drive,
  because Android gives Pilcrow the one file you opened, not its folder.
- On a phone whose Android System WebView is too old to keep the page apart this way
  (older than 2020), pages are shown without their scripts.

![The same four screens in the dark theme](docs/screenshots/dark.png)

On wider screens, file actions and templates sit alongside the searchable list.

![Pilcrow on a tablet in landscape orientation](docs/screenshots/tablet.png)

## Status

Pilcrow is at **0.5.0**. The editor, file handling and page sandbox have 536 automated
tests. An upgrade from 0.3.0 was checked on an Android 16 emulator with local files, a draft included.
Handwriting was tried with the pen of a Galaxy S22 Ultra: the line follows it by about 12 milliseconds.
Opening a Markdown file from Google Drive through Pilcrow’s **Open a note** was confirmed
on a phone running Android 16. That check covered opening the file only.
See the [changelog](CHANGELOG.md).

Until it has more hours behind it, try it on notes you have a backup of, and please
[open an issue](../../issues) when something goes wrong.

Known limits in this version:

- Files over 5 MB, and files that are not UTF-8, open read-only. Files over 16 MB do not open.
- Tables and properties are shown formatted and are edited as text when you tap them.
- Images in Markdown notes are not shown.
- Handwriting has been tried with a pen on one phone model only. How closely the line follows the pen
  may differ on others.
- "Find in note" does not look inside handwriting. Turn it into text to find it.
- Turning handwriting into text needs a phone with an ARM processor, which is nearly every phone.
- CSV previews show up to 1,000 data rows and 200 columns. Source includes the whole file.
- Android can give the same file two different addresses. If it appears twice, use
  Remove from recents on the extra entry. This leaves the file and drafts alone.
- Home searches recent file names and locations only. There is no folder browser or
  full-text search across files.

## Install

Pilcrow needs Android 10 or newer. Download `pilcrow-0.5.0.apk` from the
[latest release](https://github.com/kleokl7/pilcrow/releases/latest) and open it on your phone.
Android may ask for permission to install from that source. Once installed, open Pilcrow
and [choose a note from Google Drive](#open-a-note-from-google-drive) or your phone.

## Build it yourself

You need JDK 21, Node.js 24 and the Android SDK with platform 37.

```bash
git clone https://github.com/kleokl7/pilcrow.git
cd pilcrow
echo "sdk.dir=/path/to/your/android/sdk" > local.properties
(cd editor && npm ci)
./gradlew :app:assembleDebug        # app/build/outputs/apk/debug/
```

Run the tests:

```bash
(cd editor && npm test && npm run typecheck)   # the editor
./gradlew :app:testDebugUnitTest               # file handling and saving
```

`scripts/install.sh` builds the app and installs it on a phone connected with adb.
`scripts/smoke.sh` installs the release build on a phone or an emulator and checks that the
app starts and its editor page loads.

## How it is built

Pilcrow is one Android activity that hosts a WebView.

- [`editor/`](editor) is the interface, written in TypeScript on
  [CodeMirror 6](https://codemirror.net/). The Markdown source is always the document. The
  formatted view is a layer of decorations over that source, which is why switching views
  can never change the file.
- [`app/`](app) is Kotlin. It owns everything that touches a file: reading and writing
  through the Storage Access Framework, text encoding, drafts, autosave, the read-back
  check, the conflict guard and the list of recent notes.
- The two sides talk through a small JSON bridge, which Android offers to the app's own page
  only. The editor is loaded from the app's own assets and has no network access.
- HTML notes are served to a sandboxed frame from a separate address by
  [`PageServer.kt`](app/src/main/java/dev/pilcrow/editor/PageServer.kt).
- [`design/`](design) holds the logo and the mockups the interface was built from.

## Credits

Pilcrow stands on [CodeMirror](https://codemirror.net/) and
[Lezer](https://lezer.codemirror.net/) by Marijn Haverbeke and contributors, and uses [Fraunces](https://fraunces.undercase.xyz/) for headings and
[Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) from the Braille
Institute. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Pilcrow is an independent project. It is not affiliated with Obsidian or Google.

## License

[MIT](LICENSE)
