package dev.pilcrow.editor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class RecentsStoreTest {
    @get:Rule val tmp = TemporaryFolder()
    private val store: RecentsStore by lazy { RecentsStore(File(tmp.root, "recents.json")) }

    @Test fun touchMovesAnEntryToTheTopWithoutDuplicating() {
        store.touch("content://a/1", "One.md", "Drive", true, 100)
        store.touch("content://a/2", "Two.md", "Drive", false, 200)
        store.touch("content://a/1", "One renamed.md", "Drive", true, 300)
        assertEquals(listOf("One renamed.md", "Two.md"), store.list().map { it.name })
        assertEquals(300, store.list().first().openedAt)
    }

    @Test fun listIsCappedAtTwenty() {
        for (i in 1..25) store.touch("content://a/$i", "$i.md", "Drive", true, i.toLong())
        assertEquals(20, store.list().size)
        assertEquals("25.md", store.list().first().name)
        assertEquals("6.md", store.list().last().name)
    }

    @Test fun findAndRemoveWorkById() {
        store.touch("content://a/1", "One.md", "Drive", true, 100)
        val id = store.list().single().id
        assertEquals("content://a/1", store.find(id)!!.uri)
        assertTrue(store.find(id)!!.persisted)
        store.remove(id)
        assertNull(store.find(id))
    }

    @Test fun entriesSurviveANewInstance() {
        store.touch("content://a/1", "One.md", "Drive", false, 100)
        val again = RecentsStore(File(tmp.root, "recents.json"))
        assertEquals("One.md", again.list().single().name)
        assertEquals("Drive", again.list().single().place)
    }

    @Test fun corruptFileReadsAsEmpty() {
        File(tmp.root, "recents.json").writeText("[[[")
        assertTrue(store.list().isEmpty())
        store.touch("content://a/1", "One.md", "Drive", true, 100)
        assertEquals(1, store.list().size)
    }

    @Test fun aNoteKeepsItsPositionWhenItIsOpenedAgain() {
        store.touch("content://a/1", "One.md", "Drive", true, 100)
        val id = store.list().single().id
        store.setPosition(id, 120, 80)
        store.touch("content://a/1", "One.md", "Drive", true, 300)
        val again = RecentsStore(File(tmp.root, "recents.json")).find(id)!!
        assertEquals(120, again.cursor)
        assertEquals(80, again.top)
        assertEquals(300, again.openedAt)
    }

    @Test fun aPositionForANoteThatIsNotListedIsDropped() {
        store.setPosition("nobody", 5, 5)
        assertTrue(store.list().isEmpty())
    }

    @Test fun aPositionThatDidNotMoveIsNotWrittenAgain() {
        val file = File(tmp.root, "recents.json")
        store.touch("content://a/1", "One.md", "Drive", true, 100)
        val id = store.list().single().id
        store.setPosition(id, 120, 80)
        file.setLastModified(5_000)
        store.setPosition(id, 120, 80)
        assertEquals(5_000, file.lastModified())
        store.setPosition(id, 121, 80)
        assertEquals(121, store.find(id)!!.cursor)
    }

    @Test fun aWriteLeavesNoTemporaryFileBehind() {
        store.touch("content://a/1", "One.md", "Drive", true, 100)
        assertEquals(listOf("recents.json"), tmp.root.list()!!.toList())
    }

    @Test fun pinsSurviveReopensAndNormalEviction() {
        val uri = "content://a/pinned"
        store.touch(uri, "Old.md", "Drive", true, 1)
        store.setPosition(idOf(uri), 20, 10)
        store.setPinned(idOf(uri), true)
        store.touch(uri, "New.md", "Drive", true, 2)
        for (i in 3..30) store.touch("content://a/$i", "$i.md", "Drive", true, i.toLong())
        val again = RecentsStore(File(tmp.root, "recents.json"))
        assertEquals(21, again.list().size)
        val pin = again.find(idOf(uri))!!
        assertTrue(pin.pinned)
        assertEquals(20, pin.cursor)
        assertEquals("New.md", pin.name)
        again.setPinned(idOf(uri), false)
        assertEquals(20, store.list().size)
    }

    @Test fun oldEntriesWithoutAPinFlagStillOpen() {
        val file = File(tmp.root, "recents.json")
        file.writeText("""[{"id":"a","uri":"content://a","name":"Old.md","openedAt":10,"cursor":4}]""")
        assertEquals(4, store.find("a")!!.cursor)
        assertEquals(false, store.find("a")!!.pinned)
        store.setPinned("a", true)
        assertTrue(RecentsStore(file).find("a")!!.pinned)
    }
}
