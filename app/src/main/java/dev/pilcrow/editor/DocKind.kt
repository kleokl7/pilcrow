package dev.pilcrow.editor

/**
 * What kind of file a note is, which decides how the web app shows it: "markdown", "html", "svg" or "csv".
 * The extension decides first, because Drive often reports a vague type; the reported type decides when there is none.
 */
object DocKind {
    private val BY_EXTENSION = mapOf(
        "html" to "html", "htm" to "html", "xhtml" to "html",
        "svg" to "svg",
        "csv" to "csv", "tsv" to "csv", "tab" to "csv",
    )
    private val BY_TYPE = mapOf(
        "text/html" to "html", "application/xhtml+xml" to "html",
        "image/svg+xml" to "svg",
        "text/csv" to "csv", "text/comma-separated-values" to "csv", "text/tab-separated-values" to "csv",
    )

    /** The types the picker and "Open with" offer besides Markdown and plain text. */
    val OTHER_TYPES: List<String> = BY_TYPE.keys.toList()

    private val TYPE_FOR = mapOf(
        "html" to "text/html", "htm" to "text/html", "xhtml" to "application/xhtml+xml",
        "svg" to "image/svg+xml",
        "csv" to "text/csv", "tsv" to "text/tab-separated-values", "tab" to "text/tab-separated-values",
        "txt" to "text/plain",
    )

    /** The type to create a file of this name with. The wrong one makes Android add an extension of its own. */
    fun typeFor(name: String): String = TYPE_FOR[extension(name)] ?: "text/markdown"

    private fun extension(name: String): String = name.substringAfterLast('.', "").lowercase()

    fun of(name: String, mime: String?): String =
        BY_EXTENSION[extension(name)] ?: BY_TYPE[mime?.lowercase()?.substringBefore(';')?.trim()] ?: "markdown"
}
