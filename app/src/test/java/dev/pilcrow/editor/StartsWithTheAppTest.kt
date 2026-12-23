package dev.pilcrow.editor

import java.io.File
import java.util.Properties
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Test
import org.w3c.dom.Element

/**
 * Looks at the manifest the app is really built with, libraries included. Nothing of Google's handwriting library may start
 * with the app, and an update of it can bring its own start back under another name.
 */
class StartsWithTheAppTest {
    private val manifest: Element by lazy {
        val config = Properties().apply { load(StartsWithTheAppTest::class.java.getResourceAsStream("/com/android/tools/test_config.properties")!!) }
        DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(File(config.getProperty("android_merged_manifest"))).documentElement
    }

    private fun names(tag: String, within: Element = manifest): List<String> {
        val found = within.getElementsByTagName(tag)
        return List(found.length) { (found.item(it) as Element).getAttribute("android:name") }
    }

    @Test fun `only these start with the app`() {
        assertEquals(listOf("androidx.startup.InitializationProvider"), names("provider"))
        val startup = manifest.getElementsByTagName("provider").item(0) as Element
        assertEquals(
            setOf("androidx.lifecycle.ProcessLifecycleInitializer", "androidx.profileinstaller.ProfileInstallerInitializer"),
            names("meta-data", startup).toSet(),
        )
        assertEquals("", (manifest.getElementsByTagName("application").item(0) as Element).getAttribute("android:name"))
    }

    @Test fun `the app asks for these permissions and no others`() {
        val own = names("uses-permission").filterNot { it.endsWith(".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION") }
        assertEquals(setOf("android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE", "android.permission.WAKE_LOCK"), own.toSet())
    }
}
