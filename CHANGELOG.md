# Changelog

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
