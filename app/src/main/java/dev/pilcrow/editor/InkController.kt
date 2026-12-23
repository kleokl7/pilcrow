package dev.pilcrow.editor

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Why handwriting could not be turned into text. */
enum class InkFailure {
    /** The language could not be downloaded: no connection, or no answer. */
    DOWNLOAD,

    /** The language is not on the phone any more. */
    MISSING,
    OTHER,
}

/** One written line: each stroke as x, y, x, y… in the units of its page, and the size of the space it was written in. */
class InkLine(val width: Float, val height: Float, val strokes: List<FloatArray>)

/** What reads handwriting. Answers come on the thread that asked. */
interface InkEngine {
    /** Gets the language onto the phone. Answers null when it is there. */
    fun download(language: String, done: (InkFailure?) -> Unit)

    /** One text for each line, or the reason there is none. */
    fun recognize(language: String, lines: List<InkLine>, done: (List<String>?, InkFailure?) -> Unit)
}

/**
 * Turning handwriting into text. It is off until the user turns it on by choosing a language, and nothing of the
 * library that does it runs before that: Google's library reports usage statistics once it has started.
 *
 * No Android imports. All calls on one thread.
 *
 * @param start starts the library, or returns null on a phone it does not run on. Called when it is first needed.
 * @param clear deletes the languages on the phone, unless the library is running. Then the next start of the app does it.
 */
class InkController(
    private val start: () -> InkEngine?,
    private val clear: () -> Unit,
    private val getLanguage: () -> String?,
    private val setLanguage: (String?) -> Unit,
    private val scheduler: Scheduler,
    private val emit: (JSONObject) -> Unit,
) {
    private var started: InkEngine? = null
    private fun engine(): InkEngine? = started ?: start().also { started = it }

    /** The download under way. An answer to an earlier one no longer counts. */
    private var attempt = 0
    private var wait: Scheduler.Cancellable? = null

    /** The app has started. What was left when this was turned off, or never got as far as being on, goes now. */
    fun appStarted() {
        if (getLanguage() == null) clear()
    }

    /** The user agreed: get this language and, once it is here, remember that it is on. */
    fun turnOn(language: String) {
        if (!TAG.matches(language)) return
        endAttempt()
        val engine = engine() ?: return say("unavailable")
        val mine = attempt
        var told = false
        wait = scheduler.schedule(DOWNLOAD_WAIT_MS) {
            if (mine != attempt) return@schedule
            told = true
            say("download")
        }
        engine.download(language) { failure ->
            if (mine != attempt) return@download
            endAttempt()
            if (failure == null) {
                setLanguage(language)
                say(null)
            } else if (!told) {
                say(if (failure == InkFailure.DOWNLOAD) "download" else "unavailable")
            }
        }
    }

    fun turnOff() {
        endAttempt()
        setLanguage(null)
        clear()
        say(null)
    }

    /** `request` is a list of lines, each [width, height, [[x, y, x, y…], …]]. The answer carries the same `ref`. */
    fun recognize(ref: String, request: String) {
        val language = getLanguage() ?: return answer(ref, error = "off")
        val lines = parse(request) ?: return answer(ref, error = "failed")
        val engine = engine() ?: return answer(ref, error = "unavailable")
        engine.recognize(language, lines) { texts, failure ->
            when {
                texts != null -> answer(ref, lines = texts)
                failure == InkFailure.MISSING -> {
                    if (getLanguage() == language) setLanguage(null)
                    say(null)
                    answer(ref, error = "off")
                }
                else -> answer(ref, error = "failed")
            }
        }
    }

    private fun endAttempt() {
        attempt++
        wait?.cancel()
        wait = null
    }

    /** Tells the web app which language is on, and what went wrong on the way to another. */
    private fun say(error: String?) =
        emit(JSONObject().put("type", "ink").put("language", getLanguage() ?: JSONObject.NULL).apply { if (error != null) put("error", error) })

    private fun answer(ref: String, lines: List<String>? = null, error: String? = null) =
        emit(JSONObject().put("type", "inkText").put("ref", ref).apply {
            if (lines != null) put("lines", JSONArray(lines))
            if (error != null) put("error", error)
        })

    private fun parse(request: String): List<InkLine>? = try {
        JSONArray(request).items { line ->
            line as JSONArray
            InkLine(number(line, 0), number(line, 1), line.getJSONArray(2).items { stroke ->
                stroke as JSONArray
                require(stroke.length() > 0 && stroke.length() % 2 == 0)
                FloatArray(stroke.length()) { number(stroke, it) }
            })
        }
    } catch (e: JSONException) {
        null
    } catch (e: IllegalArgumentException) {
        null
    } catch (e: ClassCastException) {
        null
    }

    private fun <T> JSONArray.items(read: (Any) -> T): List<T> = List(length()) { read(get(it)) }

    private fun number(array: JSONArray, i: Int): Float = (array.get(i) as Number).toFloat().also { require(it.isFinite()) }

    companion object {
        /**
         * After this the user hears that it did not work: without a connection the library can wait for one forever.
         * A slow download goes on, and the language is on once it is here.
         */
        const val DOWNLOAD_WAIT_MS = 120_000L
        private val TAG = Regex("[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*")
    }
}
