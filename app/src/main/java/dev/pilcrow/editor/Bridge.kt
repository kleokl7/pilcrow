package dev.pilcrow.editor

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * Calls from the web app, one JSON message each: {"call": "openRecent", "args": ["id"]}. One call per NativeApi
 * method in editor/src/bridge.ts. MainActivity hands over only messages from the app's own page; anything malformed
 * that still arrives is refused, so no message can run a call with arguments of the wrong kind.
 *
 * @param post runs a session call on the session's thread.
 * @param ink runs a call about turning handwriting into text, on the same thread.
 * @param preparePage an HTML page to show, with the reference the web app will recognise it by.
 */
class Bridge(
    private val post: (Session.() -> Unit) -> Unit,
    private val ink: (InkController.() -> Unit) -> Unit,
    private val preparePage: (ref: String, html: String) -> Unit,
) {
    /** True when the message was understood and handed on. */
    fun receive(message: String): Boolean {
        val call: String
        val args: JSONArray
        try {
            val json = JSONObject(message)
            call = json.getString("call")
            args = json.optJSONArray("args") ?: JSONArray()
        } catch (e: JSONException) {
            return false
        }
        val action = route(call, Args(args)) ?: return false
        action()
        return true
    }

    private class Args(private val array: JSONArray) {
        fun text(i: Int): String = array.opt(i) as? String ?: throw BadArgs()
        fun flag(i: Int): Boolean = array.opt(i) as? Boolean ?: throw BadArgs()
        fun int(i: Int): Int = array.opt(i) as? Int ?: throw BadArgs()
    }

    private class BadArgs : Exception()

    /** What a call does, or null for a call that does not exist or has the wrong arguments. */
    private fun route(call: String, a: Args): (() -> Unit)? = try {
        when (call) {
            "ready" -> session { onWebReady() }
            "openPicker" -> session { openPicker() }
            "createNote" -> session { createNote() }
            "createFromTemplate" -> a.text(0).let { template -> session { createNote(template) } }
            "setPinned" -> (a.text(0) to a.flag(1)).let { (id, pinned) -> session { setPinned(id, pinned) } }
            "setSort" -> a.text(0).let { sort -> session { setSort(sort) } }
            "setAppearance" -> Triple(a.text(0), a.int(1), a.flag(2)).let { (theme, size, serif) ->
                session { setAppearance(theme, size, serif) }
            }
            "openRecent" -> a.text(0).let { id -> session { openRecent(id) } }
            "findAgain" -> a.text(0).let { id -> session { findAgain(id) } }
            "forgetRecent" -> a.text(0).let { id -> session { forgetRecent(id) } }
            "docChanged" -> (a.text(0) to a.text(1)).let { (token, text) -> session { docChanged(token, text) } }
            "closeDocument" -> session { closeDocument() }
            "retrySave" -> session { retrySave() }
            "resolveConflict" -> a.text(0).let { choice -> session { resolveConflict(choice) } }
            "answerDraftOffer" -> a.flag(0).let { restore -> session { answerDraftOffer(restore) } }
            "setViewMode" -> a.text(0).let { mode -> session { setViewMode(mode) } }
            "setLineNumbers" -> a.flag(0).let { on -> session { setLineNumbers(on) } }
            "setInkPen" -> a.int(0).let { tenths -> session { setInkPen(tenths) } }
            "setPosition" -> Triple(a.text(0), a.int(1), a.int(2)).let { (token, cursor, top) -> session { setPosition(token, cursor, top) } }
            "requestDrafts" -> session { requestDrafts() }
            "readDraft" -> a.text(0).let { id -> session { readDraft(id) } }
            "discardDraft" -> a.text(0).let { id -> session { discardDraft(id) } }
            "copyText" -> a.text(0).let { text -> session { copyText(text) } }
            "openUrl" -> a.text(0).let { url -> session { openUrl(url) } }
            "exitApp" -> session { exitApp() }
            "turnOnInk" -> a.text(0).let { language -> { ink { turnOn(language) } } }
            "turnOffInk" -> { { ink { turnOff() } } }
            "recognizeInk" -> (a.text(0) to a.text(1)).let { (ref, request) -> { ink { recognize(ref, request) } } }
            "preparePage" -> (a.text(0) to a.text(1)).let { (ref, html) -> { preparePage(ref, html) } }
            else -> null
        }
    } catch (e: BadArgs) {
        null
    }

    private fun session(call: Session.() -> Unit): () -> Unit = { post(call) }
}
