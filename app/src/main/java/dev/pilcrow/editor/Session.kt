package dev.pilcrow.editor

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/**
 * Everything the app does, without Android: which note is open, what the web side is told,
 * what happens on open, close, conflict and back. No Android imports. All calls on one thread.
 *
 * The JSON it emits and the calls it receives are the bridge contract in editor/src/bridge.ts.
 */
class Session(
    private val store: DocumentStore,
    private val drafts: DraftStore,
    private val recents: RecentsStore,
    private val scheduler: Scheduler,
    private val now: () -> Long,
    private val emit: (JSONObject) -> Unit,
    private val effects: Effects,
    private val settings: Settings,
    /** Waits that many milliseconds; passed on to the save logic. Real time on the phone, nothing in tests. */
    private val pause: (Long) -> Unit = {},
) {
    /** The things only Android can do. */
    interface Effects {
        fun launchPicker(initialUri: String?)
        fun launchCreate(suggestedName: String)
        fun openUrl(url: String)
        fun copyText(text: String)
        fun closeApp()
    }

    /** What the user chose once and expects to find again: Android's preferences on the phone. */
    interface Settings {
        /** "formatted" or "source". */
        var viewMode: String
        var lineNumbers: Boolean
        var theme: String
        var textSize: Int
        var serif: Boolean
        var sort: String

        /** The language handwriting is turned into text in, or null while that is off. */
        var inkLanguage: String?

        /** The thickness of the pen for handwriting, in tenths of a unit of its page. */
        var inkPen: Int
    }

    private class Pending(val uri: String, val canWrite: Boolean, val fromPicker: Boolean)

    /**
     * A document the web side has shown. `text` is the last text of it that reached the save logic, and `baseHash`
     * the fingerprint of the file version that text was typed on.
     */
    private class Shown(val uri: String, val name: String, var text: String, val baseHash: String)

    private var webReady = false
    private var paused = false
    private var pending: Pending? = null
    @Volatile private var openUriString: String? = null
    private var openName = ""
    private var openKind = "markdown"
    private var openPlace = ""
    private var controller: SaveController? = null
    private var offeredDraftId: String? = null
    private var pendingTemplate: String? = null
    private var copyBytes: ByteArray? = null
    /** Said by the next web app once it is ready: why the note it would have shown was closed. */
    private var nextNotice: String? = null
    /** The recent entry whose file the user is looking for in the picker. The file they pick takes its place. */
    private var findingId: String? = null

    private var tokenCounter = 0
    private var currentToken: String? = null

    /** Documents that are no longer on screen. Their editor can still deliver a last change. */
    private val retired = LinkedHashMap<String, Shown>()

    /**
     * The token of the document that a reload took off the screen, while the note it belongs to is still open.
     * Words typed in it that arrive late go back on screen (see [putBack]).
     */
    private var reloadedOver: String? = null

    fun onWebReady() {
        webReady = true
        drafts.prune()
        emit(JSONObject().put("type", "settings").put("viewMode", settings.viewMode).put("lineNumbers", settings.lineNumbers)
            .put("theme", settings.theme).put("textSize", settings.textSize).put("serif", settings.serif).put("sort", settings.sort)
            .put("inkLanguage", settings.inkLanguage ?: JSONObject.NULL).put("inkPen", settings.inkPen))
        val waiting = pending
        pending = null
        if (waiting != null) load(waiting.uri, waiting.canWrite, waiting.fromPicker) else emitHome()
        nextNotice?.let { notice(it) }
        nextNotice = null
    }

    /**
     * The web app is gone: its screen was stopped because a page hung it, or Android stopped it. The note is saved
     * and closed, and calls wait for the new web app, which is told why.
     */
    fun onRendererGone() {
        webReady = false
        if (controller != null) nextNotice = "The screen stopped working, so Pilcrow closed the note. Open it again to go on."
        controller?.flush()
        retire()
    }

    fun openPicker() {
        findingId = null
        effects.launchPicker(null)
    }

    /** The picker was closed without a file. */
    fun onPickCancelled() {
        findingId = null
    }

    fun createNote(template: String? = null) {
        val name = when (template) {
            null -> "Untitled"
            "daily" -> Instant.ofEpochMilli(now()).atZone(ZoneId.systemDefault()).toLocalDate().toString()
            "meeting" -> "Meeting notes"
            "checklist" -> "Checklist"
            else -> return
        }
        copyBytes = null
        findingId = null
        pendingTemplate = template
        effects.launchCreate("$name.md")
    }

    /** A note chosen in the picker, or handed over by "Open with". */
    fun openUri(uri: String, canWrite: Boolean, fromPicker: Boolean) {
        if (!webReady) {
            pending = Pending(uri, canWrite, fromPicker)
            return
        }
        controller?.flush()
        load(uri, canWrite, fromPicker)
    }

    /** The address of the note on screen, for [openAgain]. Null on Home. May be read from any thread. */
    val openNote: String? get() = openUriString

    /** Android took the screen down while a note was open, and is building it again. */
    fun openAgain(uri: String) = openUri(uri, canWrite = store.canWrite(uri), fromPicker = false)

    fun openRecent(id: String) {
        val recent = recents.find(id) ?: return emitHome()
        controller?.flush()
        load(recent.uri, canWrite = store.canWrite(recent.uri), fromPicker = false, recentId = id)
    }

    /** The user will look for a note the app lost access to. The file they pick replaces its entry. */
    fun findAgain(id: String) {
        val recent = recents.find(id) ?: return emitHome()
        findingId = id
        effects.launchPicker(recent.uri)
    }

    /** Takes a note off the recents list. Its drafts stay where they are. */
    fun forgetRecent(id: String) {
        recents.remove(id)
        emitHome()
    }

    fun setPinned(id: String, pinned: Boolean) {
        if (openUriString != null) return
        recents.setPinned(id, pinned)
        emitHome()
    }

    /** The user chose where to create a file: either a new empty note, or the copy of a conflicted one. */
    fun onCreated(uri: String) {
        val template = pendingTemplate
        pendingTemplate = null
        val copy = copyBytes
        copyBytes = null
        if (copy != null) {
            val written = try {
                store.write(uri, copy)
                store.read(uri).contentEquals(copy)
            } catch (e: Exception) {
                false
            }
            if (!written) {
                notice("Could not save the copy. Your text is kept under Recent drafts.")
                return
            }
            // The text now lives in the copy; the old note keeps the other device's version.
            openUriString?.let { drafts.markSaved(it) }
            retire()
        } else {
            controller?.flush()
        }
        load(uri, canWrite = true, fromPicker = true, template = if (copy == null) template else null)
    }

    fun onCreateCancelled() {
        pendingTemplate = null
        copyBytes = null
    }

    /** `token` names the document the text was typed in. Text for a document that is gone never reaches the one on screen. */
    fun docChanged(token: String, text: String) {
        if (token == currentToken) {
            val current = controller ?: return
            current.onTextChanged(text)
            // In the background there may be no "two seconds later".
            if (paused) current.flush()
            return
        }
        val old = retired[token] ?: return
        if (old.text == text) return
        old.text = text
        if (token == reloadedOver && putBack(old, text)) return
        drafts.putKept(old.uri, old.name, text, old.baseHash)
    }

    /**
     * Words typed in the version that a reload replaced are the user's side of a conflict. They go back on screen
     * with the question, as if the note had not been reloaded. False when the note cannot take them.
     */
    private fun putBack(old: Shown, text: String): Boolean {
        val current = controller ?: return false
        if (openUriString != old.uri) return false
        retired[currentToken ?: ""] = Shown(old.uri, openName, current.currentText(), current.baseHash())
        // A draft that was on offer stays under Recent drafts: its question leaves the screen with the old document.
        offeredDraftId = null
        emit(documentEvent(text, readOnly = false, notice = null, draftOfferAt = null))
        current.restore(text, old.baseHash)
        return true
    }

    fun closeDocument() {
        controller?.flush()
        retire()
        emitHome()
    }

    fun retrySave() {
        controller?.retry()
    }

    fun resolveConflict(choice: String) {
        val current = controller ?: return
        val uri = openUriString ?: return
        try {
            when (choice) {
                "mine" -> current.resolve(ConflictChoice.MINE)
                "theirs" -> {
                    current.resolve(ConflictChoice.THEIRS)
                    retire()
                    // Opens the other device's version; the user's own text comes back as a draft offer.
                    load(uri, canWrite = true, fromPicker = false)
                }
                "copy" -> {
                    val target = current.resolve(ConflictChoice.COPY) as Resolution.NeedsCopyTarget
                    copyBytes = target.bytes
                    effects.launchCreate(target.suggestedName)
                }
            }
        } catch (e: Exception) {
            notice("Could not open the other version. Your text is kept under Recent drafts.")
        }
    }

    fun answerDraftOffer(restore: Boolean) {
        val id = offeredDraftId ?: return
        offeredDraftId = null
        val uri = openUriString ?: return
        val current = controller ?: return
        if (!restore) {
            drafts.discard(id)
            return
        }
        val info = drafts.find(id) ?: return
        val text = drafts.read(id) ?: return
        // Words typed since the note was opened, and not in the file yet: the restored text takes their draft's place.
        if (current.isDirty) drafts.keep(uri)
        // A new document for the web side: the editor that showed the file is replaced, and its last
        // change, if one is still on its way, must not land on the restored text.
        retired[currentToken ?: ""] = Shown(uri, openName, current.currentText(), current.baseHash())
        emit(documentEvent(text, readOnly = false, notice = null, draftOfferAt = null))
        current.restore(text, info.baseHash)
        drafts.discard(id)
    }

    fun setViewMode(mode: String) {
        if (mode != "formatted" && mode != "source") return
        settings.viewMode = mode
    }

    fun setAppearance(theme: String, textSize: Int, serif: Boolean) {
        if (theme !in setOf("system", "light", "dark") || textSize !in setOf(15, 17, 19, 21)) return
        settings.theme = theme
        settings.textSize = textSize
        settings.serif = serif
    }

    fun setSort(sort: String) {
        if (sort == "latest" || sort == "name" || sort == "oldest") settings.sort = sort
    }

    fun setLineNumbers(on: Boolean) {
        settings.lineNumbers = on
    }

    fun setInkPen(tenths: Int) {
        if (tenths in 1..200) settings.inkPen = tenths
    }

    /** Where the user was in a note: the cursor, and the first line on screen, both as offsets into the text. */
    fun setPosition(token: String, cursor: Int, top: Int) {
        if (cursor < 0 || top < 0) return
        val uri = (if (token == currentToken) openUriString else retired[token]?.uri) ?: return
        recents.setPosition(idOf(uri), cursor, top)
    }

    fun requestDrafts() {
        val rows = JSONArray()
        drafts.list().forEach {
            rows.put(JSONObject().put("id", it.id).put("name", it.name).put("updatedAt", it.updatedAt).put("saved", it.savedAt != null))
        }
        emit(JSONObject().put("type", "drafts").put("drafts", rows))
    }

    fun readDraft(id: String) {
        val info = drafts.find(id) ?: return
        val text = drafts.read(id) ?: return
        emit(JSONObject().put("type", "draftText").put("id", id).put("name", info.name).put("text", text))
    }

    fun discardDraft(id: String) {
        if (id == offeredDraftId) offeredDraftId = null
        drafts.discard(id)
    }

    fun copyText(text: String) = effects.copyText(text)

    fun openUrl(url: String) {
        if (url.startsWith("https://") || url.startsWith("http://")) effects.openUrl(url)
    }

    fun exitApp() = effects.closeApp()

    /** The app is leaving the screen: get the text onto Drive now. */
    fun onPause() {
        paused = true
        controller?.flush()
    }

    fun onResume() {
        paused = false
        reloadIfChangedElsewhere()
    }

    fun onBackPressed() = emit(JSONObject().put("type", "back"))

    // ---------------------------------------------------------------------------------------------

    private fun newToken(): String = "t${++tokenCounter}".also { currentToken = it }

    /** Takes the open document off the stage, remembering it for a change that is still on its way. */
    private fun retire() {
        val token = currentToken
        val uri = openUriString
        val current = controller
        if (token != null && uri != null && current != null) {
            retired[token] = Shown(uri, openName, current.currentText(), current.baseHash())
            while (retired.size > MAX_RETIRED) retired.remove(retired.keys.first())
        }
        reloadedOver = null
        controller = null
        currentToken = null
        openUriString = null
        offeredDraftId = null
    }

    /** @param recentId set when the note was tapped in the recents list. */
    private fun load(uri: String, canWrite: Boolean, fromPicker: Boolean, recentId: String? = null, template: String? = null) {
        // Only the picker's answer can be the note the user went looking for.
        val replaces = if (fromPicker) findingId.also { findingId = null } else null
        val meta: DocMeta
        val bytes: ByteArray
        try {
            meta = store.meta(uri)
            if ((meta.size ?: 0) > TextCodec.MAX_OPEN_BYTES) throw TooLarge()
            bytes = store.read(uri)
        } catch (e: TooLarge) {
            failOpen("This file is larger than 16 MB. Pilcrow cannot open it.")
            return
        } catch (e: NeedsPicker) {
            if (recentId != null) {
                // Usually a note that came with "Open with": access ended when the app closed. Explain before any picker.
                retire()
                emitHome()
                emit(JSONObject().put("type", "lost").put("id", recentId).put("name", recents.find(recentId)?.name ?: ""))
            } else {
                failOpen("Pilcrow no longer has access to this note. Pick it again.")
            }
            return
        } catch (e: Exception) {
            // Providers are other apps' code: anything can come out of them, and none of it may end this app.
            failOpen("Could not open this note.")
            return
        }

        val replaced = replaces?.takeIf { it != idOf(uri) }?.let(recents::find)
        if (replaced != null) recents.remove(replaced.id)
        show(uri, canWrite, meta, bytes, template)
        if (replaced?.pinned == true) recents.setPinned(idOf(uri), true)
    }

    /**
     * A note that another device changed while the app was away is shown as it is now. Not when text typed here
     * is still unsaved: the next save asks then. A file that cannot be reached right now changes nothing.
     */
    private fun reloadIfChangedElsewhere() {
        val uri = openUriString ?: return
        val watched = controller ?: return
        val fresh = try {
            watched.newerVersion()
        } catch (e: Exception) {
            null
        } ?: return
        // Reading the file can take seconds, and the user may have typed meanwhile: those words wait their turn on
        // this thread. They go first, and the note is replaced only if it is then still open with nothing unsaved.
        scheduler.schedule(0) {
            if (controller !== watched || openUriString != uri || !watched.isSettled) return@schedule
            val replaced = currentToken
            show(uri, canWrite = true, fresh.meta, fresh.bytes)
            // Words can still be on their way from the editor that was just replaced: see putBack.
            reloadedOver = replaced
            notice("This note changed on another device. Pilcrow loaded the new version.")
        }
    }

    /** Puts a file that was just read on screen, in place of whatever was there. */
    private fun show(uri: String, canWrite: Boolean, meta: DocMeta, bytes: ByteArray, template: String? = null) {
        retire()
        // Asked every time, also for "Open with": some senders allow it. The list remembers whether it worked.
        val persisted = store.persist(uri, canWrite)
        openPlace = store.providerLabel(uri)
        recents.touch(uri, meta.name, openPlace, persisted, now())
        openUriString = uri
        openName = meta.name
        openKind = DocKind.of(meta.name, meta.mime)

        when (val decoded = TextCodec.decode(bytes)) {
            is DecodeResult.ReadOnly ->
                emit(documentEvent(decoded.text, readOnly = true, notice = decoded.reason, draftOfferAt = null))
            is DecodeResult.Ok -> {
                val doc = decoded.doc
                if (!canWrite) {
                    emit(documentEvent(doc.text, readOnly = true, notice = NO_WRITE, draftOfferAt = null))
                    return
                }
                val offer = draftToOffer(uri, doc.text)
                offeredDraftId = offer?.id
                // The document first, so that the web side has a screen for the save state that follows.
                val event = documentEvent(doc.text, readOnly = false, notice = null, draftOfferAt = offer?.updatedAt)
                // The editor inserts the template as one undoable change, through the ordinary draft and save path.
                if (template != null && openKind == "markdown" && doc.text.isEmpty() && offer == null) event.put("template", template)
                emit(event)
                controller = SaveController(store, drafts, scheduler, pause) { state ->
                    emit(JSONObject().put("type", "saveState").put("state", state.name.lowercase()))
                }.also { it.open(uri, meta.name, bytes, meta, doc.eol, doc.bom) }
                if (doc.mixedEol) notice("This note mixed two kinds of line endings. It will be saved with one.")
            }
        }
    }

    /**
     * The newest unsaved draft of this file, if it says something the file does not. It is set aside
     * first, so that typing in the note cannot overwrite it before the user has answered.
     */
    private fun draftToOffer(uri: String, fileText: String): DraftInfo? {
        val (info, text) = drafts.unsavedFor(uri) ?: return null
        if (text == fileText) {
            if (info.kept) drafts.discard(info.id) else drafts.markSaved(uri)
            return null
        }
        return if (info.kept) info else drafts.keep(uri) ?: info
    }

    private fun failOpen(message: String) {
        retire()
        emitHome()
        notice(message)
    }

    private fun emitHome() {
        val rows = JSONArray()
        recents.list().forEach { recent ->
            rows.put(
                JSONObject().put("id", recent.id).put("name", recent.name).put("place", recent.place)
                    .put("openedAt", recent.openedAt).put("pinned", recent.pinned)
                    .put("unsavedAt", drafts.unsavedFor(recent.uri)?.first?.updatedAt ?: JSONObject.NULL)
                    .put("lost", !store.hasAccess(recent.uri)),
            )
        }
        emit(JSONObject().put("type", "home").put("recents", rows))
    }

    /** The open note, as a new document for the web side: it gets a token of its own. */
    private fun documentEvent(text: String, readOnly: Boolean, notice: String?, draftOfferAt: Long?): JSONObject {
        val left = openUriString?.let { recents.find(idOf(it)) }
        return JSONObject().put("type", "document").put("token", newToken()).put("name", openName).put("kind", openKind).put("place", openPlace)
            .put("text", text).put("readOnly", readOnly).put("notice", notice ?: JSONObject.NULL).put("draftOfferAt", draftOfferAt ?: JSONObject.NULL)
            .put("cursor", left?.cursor ?: 0).put("top", left?.top ?: 0)
    }

    private fun notice(message: String) {
        emit(JSONObject().put("type", "notice").put("message", message))
    }

    private companion object {
        const val NO_WRITE = "Pilcrow may read this note but not change it. To edit it, go back and choose it with Open a note."
        const val MAX_RETIRED = 8
    }
}
