package dev.pilcrow.editor

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class InkControllerTest {
    private class FakeEngine : InkEngine {
        val calls = ArrayList<String>()
        val downloads = ArrayList<(InkFailure?) -> Unit>()
        var lines: List<InkLine> = emptyList()
        var answer: (List<String>?, InkFailure?) -> Unit = { _, _ -> }
        override fun download(language: String, done: (InkFailure?) -> Unit) {
            calls += "download $language"
            downloads += done
        }
        override fun recognize(language: String, lines: List<InkLine>, done: (List<String>?, InkFailure?) -> Unit) {
            calls += "recognize $language"
            this.lines = lines
            answer = done
        }
        override fun keepOnly(language: String?) { calls += "keep only $language" }
    }

    private val engine = FakeEngine()
    private var started = 0
    private var available = true
    private val emitted = ArrayList<JSONObject>()
    private val scheduler = FakeScheduler()
    private var language: String? = null
    private val ink = InkController(
        start = { started++; if (available) engine else null },
        getLanguage = { language }, setLanguage = { language = it },
        scheduler = scheduler, emit = { emitted += it },
    )
    private val last get() = emitted.last()
    private val request = """[[384,40,[[1,2,3,4],[5.5,6]]],[384,40,[[7,8]]]]"""

    @Test fun `nothing of the library is started before the user turns it on`() {
        ink.recognize("r1", request)
        ink.turnOff()
        assertEquals(0, started)
        assertTrue(engine.calls.isEmpty())
    }

    @Test fun `turning it on downloads the language and remembers it once it is here`() {
        ink.turnOn("en-US")
        assertEquals(listOf("download en-US"), engine.calls)
        assertNull(language)
        assertTrue(emitted.isEmpty())
        engine.downloads.last()(null)
        assertEquals("en-US", language)
        assertEquals("ink", last.getString("type"))
        assertEquals("en-US", last.getString("language"))
        assertFalse(last.has("error"))
    }

    @Test fun `without a connection it stays off and says why`() {
        ink.turnOn("en-US")
        engine.downloads.last()(InkFailure.DOWNLOAD)
        assertNull(language)
        assertTrue(last.isNull("language"))
        assertEquals("download", last.getString("error"))
    }

    @Test fun `on a phone the library has no code for, it says so and does not ask again and again`() {
        available = false
        ink.turnOn("en-US")
        assertNull(language)
        assertEquals("unavailable", last.getString("error"))
    }

    @Test fun `a download that takes too long is said to have failed, and a language that comes after all is used`() {
        ink.turnOn("en-US")
        scheduler.advance(InkController.DOWNLOAD_WAIT_MS)
        assertEquals("download", last.getString("error"))
        assertNull(language)
        engine.downloads.last()(null)
        assertEquals("en-US", language)
        assertEquals("en-US", last.getString("language"))
        assertFalse(last.has("error"))
    }

    @Test fun `a download that fails after it was given up is not said twice`() {
        ink.turnOn("en-US")
        scheduler.advance(InkController.DOWNLOAD_WAIT_MS)
        engine.downloads.last()(InkFailure.DOWNLOAD)
        assertEquals(1, emitted.size)
    }

    @Test fun `no language stays behind when another one was asked for meanwhile`() {
        ink.turnOn("en-US")
        ink.turnOn("el")
        engine.downloads[0](null)
        assertNull(language)
        assertEquals(listOf("download en-US", "download el"), engine.calls)
        engine.downloads[1](null)
        assertEquals("el", language)
        assertEquals("keep only el", engine.calls.last())
        // The other way round: the first comes last.
        ink.turnOn("de")
        ink.turnOn("fr")
        engine.downloads[3](null)
        engine.downloads[2](null)
        assertEquals("fr", language)
        assertEquals("keep only fr", engine.calls.last())
    }

    @Test fun `an answer in time ends the wait`() {
        ink.turnOn("en-US")
        engine.downloads.last()(null)
        scheduler.advance(InkController.DOWNLOAD_WAIT_MS * 2)
        assertEquals(1, emitted.size)
    }

    @Test fun `another language takes the place of the first, which is deleted`() {
        language = "en-US"
        ink.turnOn("el")
        assertEquals("en-US", language)
        engine.downloads.last()(null)
        assertEquals("el", language)
        assertEquals(listOf("download el", "keep only el"), engine.calls)
    }

    @Test fun `a failed change of language keeps the one that works`() {
        language = "en-US"
        ink.turnOn("el")
        engine.downloads.last()(InkFailure.DOWNLOAD)
        assertEquals("en-US", language)
        assertEquals("en-US", last.getString("language"))
        assertEquals("download", last.getString("error"))
    }

    @Test fun `turning it off forgets and deletes the language, also while one is on its way`() {
        language = "en-US"
        ink.turnOn("el")
        ink.turnOff()
        assertNull(language)
        assertTrue(last.isNull("language"))
        assertEquals("keep only null", engine.calls.last())
        engine.calls.clear()
        engine.downloads.last()(null)
        assertNull(language)
        assertEquals(listOf("keep only null"), engine.calls)
    }

    @Test fun `written lines come back as text, for the drawing that asked`() {
        language = "en-US"
        ink.recognize("r7", request)
        assertEquals(2, engine.lines.size)
        assertEquals(384f, engine.lines[0].width, 0f)
        assertEquals(40f, engine.lines[0].height, 0f)
        assertEquals(listOf(1f, 2f, 3f, 4f), engine.lines[0].strokes[0].toList())
        assertEquals(listOf(5.5f, 6f), engine.lines[0].strokes[1].toList())
        engine.answer(listOf("one", "two"), null)
        assertEquals("inkText", last.getString("type"))
        assertEquals("r7", last.getString("ref"))
        assertEquals(JSONArray(listOf("one", "two")).toString(), last.getJSONArray("lines").toString())
    }

    @Test fun `when the language is no longer on the phone, it is off again`() {
        language = "en-US"
        ink.recognize("r1", request)
        engine.answer(null, InkFailure.MISSING)
        assertNull(language)
        assertEquals("ink", emitted[emitted.size - 2].getString("type"))
        assertTrue(emitted[emitted.size - 2].isNull("language"))
        assertEquals("off", last.getString("error"))
    }

    @Test fun `every question gets an answer, whatever goes wrong`() {
        ink.recognize("off", request)
        assertEquals("off", last.getString("error"))
        language = "en-US"
        for (bad in listOf("", "{}", "[[384,40]]", """[["a",40,[[1,2]]]]""", "[[384,40,[[1]]]]", "[[384,40,[[1,null]]]]")) {
            ink.recognize("bad", bad)
            assertEquals(bad, "failed", last.getString("error"))
        }
        ink.recognize("lib", request)
        engine.answer(null, InkFailure.OTHER)
        assertEquals("failed", last.getString("error"))
        available = false
        val fresh = InkController({ null }, { language }, { language = it }, scheduler) { emitted += it }
        fresh.recognize("none", request)
        assertEquals("unavailable", last.getString("error"))
    }

    @Test fun `only a language tag is taken for a language`() {
        for (bad in listOf("", "english please", "../../x", "e", "en_US")) ink.turnOn(bad)
        assertTrue(engine.calls.isEmpty())
        assertEquals(0, started)
    }

    @Test fun `the library is started once`() {
        ink.turnOn("en-US")
        engine.downloads.last()(null)
        ink.recognize("r1", request)
        ink.turnOff()
        assertEquals(1, started)
    }
}
