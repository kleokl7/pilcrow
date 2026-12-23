# Changelog

## 0.5.0 (2026-12-23)

### Added

- **Handwriting.** The pen on the formatting bar opens a page to write on with a pen or a finger. The drawing goes into
  the note between your paragraphs, as handwriting. The pen comes in four thicknesses, and the eraser takes one stroke or
  the whole page. Tap a drawing to edit or delete it. Drafts, saving and the question about a note that changed
  elsewhere cover it as they cover typed text. In other Markdown apps it is a code block.
- **Turn into text.** Tap a drawing to have its words written under it. This is off until you agree to it: it uses
  Google's ML Kit, which downloads a language once and sends Google usage statistics, but not your handwriting or the
  text. "Handwriting language" in the note's More menu changes the language or turns it off again.

### Changed

- The download grows from 7 MB to 10.5 MB, because of the code that reads handwriting.

### Fixed

- A note that ends in a code block nobody has closed could fail to open.

## 0.4.0 (2026-12-21)

### Fixed: your text and your files

- If a save failed halfway and you then undid your change, Pilcrow took the note for saved and could leave a
  damaged file in your storage. It now writes the note again.
- "Keep mine" no longer throws the other version away. A copy of it stays under Recent drafts for a week. If the
  other version cannot be read, nothing is overwritten.
- After a save that failed, the next try did not look whether another device had changed the note, and replaced that
  version without a word. Pilcrow now asks, as it does everywhere else.
- Restore on "Restore unsaved changes" no longer drops what you typed since you opened the note. Those words stay
  under Recent drafts.
- After "Open with", a change of the display size or language, or Android stopping the app in the background, could
  bring back that note although you had moved on. Pilcrow now comes back to the note that was open, or to Home.
- A note could stay on "Not saved" although nothing was left to save.
- A copy of a CSV, HTML or SVG file keeps its file type. It was saved as Markdown.
- A recent note that Pilcrow may only read opens read-only and says why. Before, you could type in it and the
  save failed.
- Files with the old Mac line endings (CR) keep them.
- Files over 16 MB are refused with a message. They could close the app.

### Fixed: formatting

- The formatting buttons no longer change the first line of a note in which you have not tapped yet.
- Italic on bold text adds italic. It removed the bold.
- Bold, italic, code and strikethrough no longer double marks that are already there. Marked words inside the
  selection become part of it, several lines are marked one by one, and spaces, bullets and checkboxes stay outside
  the marks.
- The numbered list button counts up, and continues the list above. Every item used to be "1."
- Indent nests an item under a numbered item or a checkbox the way Markdown needs, and follows tabs.
- The list buttons skip blank lines.

### Changed

- **Colour now has a meaning.** Terracotta marks your Markdown, the cursor, links and text that is not saved yet.
  Buttons and things that are on are pine green. On Home, a note with unsaved text carries the bar of the logo in its margin.
- Home is quieter: plain file icons, and a note without access is dimmed. The list stays where you left it when you
  come back from a note, and its times stay current.
- The formatting bar appears when you tap in the text, so a note you only read has the whole screen. Undo stays in
  reach after you tick a checkbox. A new, empty note opens with the keyboard up.
- When a note changed on another device, each choice says what happens to both versions.
- The outline shows headings with their `#` marks, and the properties bar names the properties.
- Checkboxes are easier to hit, small grey text has more contrast, and lines keep a readable length on tablets.
- A full stop after a link no longer drops to a line of its own.

## 0.3.0 (2026-12-13)

### New

- Pin files above recent notes. Search recent names and storage locations, sort by name or
  opening time, and remove individual entries without deleting the files.
- Create a daily note, meeting notes or a checklist from the home menu. The template is one
  undoable edit in the new file.
- Open the note outline to jump to headings or checklist items, check task progress and see
  note statistics. Large notes may show a partial outline. Word counts and reading time are
  based on the source and shown for notes up to one million characters.
- Choose a theme, body typeface and text size in Appearance. The app remembers these choices.
- Match case or whole words in Find and Replace, and copy the full source from the note menu.
- Filter and sort the rows shown in a CSV or TSV preview. The underlying text stays in file order.

### Changed

- A new home screen, day and night illustrations, clearer type, file icons and larger formatting
  controls. Undo and Redo show when they are available.
- On wider screens, templates and file actions sit beside the searchable list.
- A search match inside a table or properties block reveals its source while Find is open.
- Deleting a draft from Recent drafts asks for confirmation.

## 0.2.0 (2026-12-08)

### New

- **A note follows what other devices do.** When you come back to Pilcrow and the open note was changed
  somewhere else, Pilcrow loads the new version and says so. Before, you found out only at your next save,
  as a question. If you have text that is not saved yet, nothing is loaded and Pilcrow still asks first.
- **A note opens where you left it.** Pilcrow remembers the cursor and the part of the note that was on
  screen, for the notes on the home screen.
- **Find and replace, sized for a thumb.** "Find in note" opens a bar under the title: it goes to the first
  match as you type, counts the matches ("2 of 7") and steps through them. The ⇄ button opens a second row
  to replace one match or all of them. Back closes the bar.
- **Four more buttons in the bar above the keyboard:** link, quote, code and strikethrough. The bar now
  scrolls sideways; the half button at its right edge shows that there is more.
- **Keyboard shortcuts**, for a keyboard connected to the phone or tablet: Ctrl+B bold, Ctrl+I italic,
  Ctrl+E code, Ctrl+K link, Ctrl+Shift+X strikethrough, Ctrl+F find, and Tab and Shift+Tab to move a list
  item in and out.

### Changed

- Pilcrow no longer says "Drive" where it does not know that. The line under the title names the place the
  note is saved to ("Saved to Drive", "Saved on this phone", "Saved to Nextcloud"), the button on the home
  screen is "Open a note", and the messages about lost access name no storage.

### For people who build it

- The tests and a debug build now run on GitHub for every push to `main` and every pull request.

## 0.1.1 (2026-11-16)

### New

- **HTML, SVG and CSV files.** An HTML file opens as a web page, an SVG file as a picture and
  a CSV or TSV file as a table. The ¶ button shows the source, which you edit and save like a
  note. Links on a page open in your browser.
- **Line numbers.** Turn them on in the ⋮ menu. They sit in the left margin in both views of a
  note and in the source of every other file.

### Fixed

- A note opened with "Open with" in the Drive app stopped opening once Pilcrow had closed,
  because Drive lends such a note only until then. Pilcrow now asks to keep access every time.
  When access has ended anyway, the note says so on the home screen, and finding it once in the
  picker keeps it for good. The note found that way takes the old entry's place in the list.
- A note opened with "Open with" now opens in the view you chose last, as other notes do.

### Changed

- Pilcrow now has the internet permission. Only HTML pages use it, to load their styles,
  scripts and pictures. The app's own screens still load nothing from outside.
- The connection between the app's page and Android is now offered to the app's own page
  only, and each message is checked on arrival. An HTML page runs in a sandbox, from an
  address of its own, and cannot reach it. A link opens the browser only for a tap. A page
  that hangs the screen is stopped, and the note is closed with a message.

## 0.1.0 (2026-11-16)

First public version.
