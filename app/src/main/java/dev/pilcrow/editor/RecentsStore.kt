package dev.pilcrow.editor

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * `persisted` says whether Android kept access to the file. `cursor` and `top` are where the user was in the note:
 * the cursor and the first line on screen, as offsets into the text.
 */
data class Recent(
    val id: String, val uri: String, val name: String, val place: String, val openedAt: Long, val persisted: Boolean,
    val cursor: Int = 0, val top: Int = 0,
)

/** The notes opened last, newest first. */
class RecentsStore(private val file: File) {

    fun list(): List<Recent> =
        try {
            val array = JSONArray(file.readText())
            (0 until array.length()).map { i ->
                val o = array.getJSONObject(i)
                Recent(o.getString("id"), o.getString("uri"), o.getString("name"), o.optString("place", ""),
                    o.getLong("openedAt"), o.optBoolean("persisted", false), o.optInt("cursor", 0), o.optInt("top", 0))
            }.sortedByDescending { it.openedAt }.take(MAX)
        } catch (e: Exception) {
            emptyList()
        }

    fun touch(uri: String, name: String, place: String, persisted: Boolean, at: Long) {
        val id = idOf(uri)
        val all = list()
        val old = all.firstOrNull { it.id == id }
        save(listOf(Recent(id, uri, name, place, at, persisted, old?.cursor ?: 0, old?.top ?: 0)) + all.filter { it.id != id })
    }

    fun setPosition(id: String, cursor: Int, top: Int) {
        val all = list()
        val old = all.firstOrNull { it.id == id } ?: return
        // Asked for whenever the app leaves the screen, which is also when Android may stop it: write only what changed.
        if (old.cursor == cursor && old.top == top) return
        save(all.map { if (it.id == id) it.copy(cursor = cursor, top = top) else it })
    }

    fun remove(id: String) = save(list().filter { it.id != id })

    fun find(id: String): Recent? = list().firstOrNull { it.id == id }

    private fun save(recents: List<Recent>) {
        val array = JSONArray()
        recents.sortedByDescending { it.openedAt }.take(MAX).forEach {
            array.put(JSONObject().put("id", it.id).put("uri", it.uri).put("name", it.name).put("place", it.place)
                .put("openedAt", it.openedAt).put("persisted", it.persisted).put("cursor", it.cursor).put("top", it.top))
        }
        file.parentFile?.mkdirs()
        writeAtomically(file, array.toString())
    }

    private companion object {
        const val MAX = 20
    }
}
