package dev.pilcrow.editor

enum class SaveState { SAVED, SAVING, FAILED, CONFLICT }

enum class ConflictChoice { MINE, THEIRS, COPY }

interface Scheduler {
    fun schedule(delayMs: Long, block: () -> Unit): Cancellable

    fun interface Cancellable {
        fun cancel()
    }
}

sealed interface Resolution {
    /** "Keep mine": the save was tried; the state callback says how it went. */
    object Saved : Resolution

    /** "Load theirs": show this file; the user's own text is kept as an unsaved draft. */
    class Reload(val bytes: ByteArray, val meta: DocMeta) : Resolution

    /** "Save mine as a copy": the caller asks the user where, then writes these bytes there. */
    class NeedsCopyTarget(val suggestedName: String, val bytes: ByteArray) : Resolution
}

/**
 * Owns the latest text of the open note and gets it onto Drive.
 *
 * Every change goes to a local draft at once and to Drive two seconds after typing stops.
 * A save counts only when the file reads back equal to what was written. Before each write the
 * file is checked for a change made elsewhere; if there is one, nothing is written and the user decides.
 *
 * No Android imports. All calls on one thread.
 */
class SaveController(
    private val store: DocumentStore,
    private val drafts: DraftStore,
    private val scheduler: Scheduler,
    /** Waits that many milliseconds. Real time on the phone, nothing in tests. */
    private val pause: (Long) -> Unit = {},
    private val onState: (SaveState) -> Unit,
) {
    private var uri = ""
    private var name = ""
    private var eol = Eol.LF
    private var bom = false
    private var knownBytes = ByteArray(0)
        set(value) {
            field = value
            knownHash = null
        }

    /** [hashOf] of [knownBytes], worked out once: it goes on every draft, which is every few keystrokes. */
    private var knownHash: String? = null
    private var knownMeta = DocMeta("", null, null, null)
    private var savedText = ""
    private var text = ""
    private var pending: Scheduler.Cancellable? = null

    /** What this controller last tried to write. The file may hold it even when the save was reported as failed. */
    private var attempted: ByteArray? = null

    /** True after a write of our own failed or did not read back: the file may now hold part of it. */
    private var ownWriteInDoubt = false

    /** What the file held when it was last looked at after such a write, if the next save may replace it. */
    private var leftBehind: ByteArray? = null
    private var state = SaveState.SAVED

    /**
     * True when the file may not hold the text: it was changed, or a write of ours went wrong halfway. Without the
     * second half, undoing back to the old text after such a write would leave the file as that write left it: empty.
     */
    val isDirty: Boolean get() = text != savedText || ownWriteInDoubt

    /** True when the file holds the text and no question is open: the only state in which the note may be replaced. */
    val isSettled: Boolean get() = state == SaveState.SAVED && !isDirty

    /** The fingerprint of the file version the text is being typed on. */
    fun baseHash(): String = knownHash ?: hashOf(knownBytes).also { knownHash = it }

    fun currentText(): String = text

    fun open(uri: String, name: String, bytes: ByteArray, meta: DocMeta, eol: Eol, bom: Boolean) {
        cancelPending()
        this.uri = uri
        this.name = name
        this.eol = eol
        this.bom = bom
        knownBytes = bytes
        knownMeta = meta
        savedText = (TextCodec.decode(bytes) as? DecodeResult.Ok)?.doc?.text ?: ""
        text = savedText
        attempted = null
        ownWriteInDoubt = false
        leftBehind = null
        emit(SaveState.SAVED)
    }

    fun onTextChanged(newText: String) {
        text = newText
        cancelPending()
        drafts.put(uri, name, newText, baseHash())
        if (!isDirty) {
            // Back to what is on Drive (an undo, for example): there is nothing to restore later.
            drafts.markSaved(uri)
            // A save that failed before it reached the file has nothing left to try again.
            if (state == SaveState.FAILED) emit(SaveState.SAVED)
            return
        }
        pending = scheduler.schedule(AUTOSAVE_MS) { save(guard = true) }
    }

    /**
     * Puts back text from a draft. `baseHash` is the fingerprint of the file the draft was typed on:
     * if the file is a different version now, nothing is written and the user is asked.
     */
    fun restore(draftText: String, baseHash: String?) {
        cancelPending()
        text = draftText
        drafts.put(uri, name, draftText, baseHash ?: baseHash())
        if (baseHash != null && baseHash != baseHash()) {
            emit(SaveState.CONFLICT)
            return
        }
        if (isDirty) pending = scheduler.schedule(AUTOSAVE_MS) { save(guard = true) }
    }

    /** Save now. Used when the app goes to the background or the note is closed. */
    fun flush() {
        cancelPending()
        if (state != SaveState.CONFLICT) save(guard = true)
    }

    fun retry() {
        if (state == SaveState.FAILED) save(guard = true)
    }

    fun resolve(choice: ConflictChoice): Resolution {
        cancelPending()
        return when (choice) {
            ConflictChoice.MINE -> {
                save(guard = false)
                Resolution.Saved
            }
            ConflictChoice.THEIRS -> {
                drafts.put(uri, name, text, baseHash())
                Resolution.Reload(store.read(uri), store.meta(uri))
            }
            ConflictChoice.COPY -> Resolution.NeedsCopyTarget(copyName(name), TextCodec.encode(text, eol, bom))
        }
    }

    /**
     * The file as another device left it, when nothing typed here waits to be saved. Null while the file is still
     * the version this controller knows, and whenever there is text of the user's to protect: the next save asks then.
     */
    fun newerVersion(): Resolution.Reload? {
        if (!isSettled) return null
        val now = store.meta(uri)
        if (sameAsKnown(now)) return null
        val current = store.read(uri)
        return if (current.contentEquals(knownBytes)) null else Resolution.Reload(current, now)
    }

    private fun save(guard: Boolean) {
        pending = null
        if (!isDirty) {
            // Nothing to write. A question or a warning that is still on screen has its answer.
            if (state != SaveState.SAVED) {
                drafts.markSaved(uri)
                emit(SaveState.SAVED)
            }
            return
        }
        val saving = text
        emit(SaveState.SAVING)
        try {
            if (guard && changedElsewhere()) {
                emit(SaveState.CONFLICT)
                return
            }
            val out = TextCodec.encode(saving, eol, bom)
            // When this fails nothing is written: a version that cannot be kept is not replaced.
            if (!guard) keepOtherVersion(out)
            attempted = out
            ownWriteInDoubt = true
            store.write(uri, out)
            // The Drive app can accept a write and still not hold it. Only what reads back counts.
            if (!readsBack(out)) {
                emit(SaveState.FAILED)
                return
            }
            ownWriteInDoubt = false
            leftBehind = null
            knownBytes = out
            knownMeta = store.meta(uri)
            savedText = saving
            drafts.markSaved(uri)
            emit(SaveState.SAVED)
        } catch (e: Exception) {
            emit(SaveState.FAILED)
        }
    }

    /** "Keep mine" replaces what another device wrote. That version goes under Recent drafts first, for a week. */
    private fun keepOtherVersion(mine: ByteArray) {
        val other = store.read(uri)
        // The user has decided about this version: if the write fails, the next try does not ask again.
        leftBehind = other
        if (other.isEmpty() || other.contentEquals(mine)) return
        val text = when (val decoded = TextCodec.decode(other)) {
            is DecodeResult.Ok -> decoded.doc.text
            is DecodeResult.ReadOnly -> decoded.text
        }
        drafts.putKept(uri, withSuffix(name, "other version"), text, baseHash = null, saved = true)
    }

    /** The provider may need a moment before a write shows up; look twice before calling it lost. */
    private fun readsBack(out: ByteArray): Boolean {
        if (store.read(uri).contentEquals(out)) return true
        pause(READ_BACK_RETRY_MS)
        return store.read(uri).contentEquals(out)
    }

    /** True when the file on Drive is no longer what this controller last read or wrote. */
    private fun changedElsewhere(): Boolean {
        if (!ownWriteInDoubt && sameAsKnown(store.meta(uri))) return false
        // Metadata moved or is not reported, or a write of our own went wrong: only the content can tell.
        val current = store.read(uri)
        if (current.contentEquals(knownBytes)) return false
        if (!ownWriteInDoubt) return attempted?.contentEquals(current) != true
        // What our own write left is ours to replace, and nobody is asked. Anything else came from another device.
        if (leftBehind?.contentEquals(current) != true && !brokenOffWrite(current)) return true
        leftBehind = current
        return false
    }

    /**
     * True when a write of [attempted] that stopped somewhere explains the content: the start of the new text, down to
     * nothing at all, or that start with the rest of the old text behind it, where a provider does not empty the file first.
     */
    private fun brokenOffWrite(current: ByteArray): Boolean {
        val new = attempted ?: return false
        var same = 0
        while (same < current.size && same < new.size && current[same] == new[same]) same++
        if (same == current.size) return true
        return knownBytes.size == current.size && (same until current.size).all { current[it] == knownBytes[it] }
    }

    /** True when size and time are both reported and are those of the version this controller knows. */
    private fun sameAsKnown(now: DocMeta): Boolean =
        now.size != null && now.lastModified != null && now.size == knownMeta.size && now.lastModified == knownMeta.lastModified

    private fun cancelPending() {
        pending?.cancel()
        pending = null
    }

    private fun emit(next: SaveState) {
        state = next
        onState(next)
    }

    companion object {
        const val AUTOSAVE_MS = 2000L
        const val READ_BACK_RETRY_MS = 400L

        fun copyName(name: String): String = withSuffix(name, "phone")

        /** "Budget.csv" → "Budget (phone).csv". The extension stays: it decides how the file opens. */
        private fun withSuffix(name: String, suffix: String): String {
            val dot = name.lastIndexOf('.')
            return if (dot > 0) "${name.substring(0, dot)} ($suffix)${name.substring(dot)}" else "$name ($suffix).md"
        }
    }
}
