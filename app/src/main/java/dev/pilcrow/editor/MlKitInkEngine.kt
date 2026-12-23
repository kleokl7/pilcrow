package dev.pilcrow.editor

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.work.Configuration
import androidx.work.WorkManager
import com.google.mlkit.common.MlKit
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions
import com.google.mlkit.vision.digitalink.recognition.Ink
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext
import com.google.mlkit.vision.digitalink.recognition.WritingArea
import java.io.File
import java.util.concurrent.Executor

/**
 * Google's ML Kit, which reads handwriting on the phone. The strokes and the text never leave it; the library itself
 * downloads languages and reports usage statistics to Google. Only [InkController] makes one, once the user agreed.
 *
 * @param executor runs the answers: the thread the controller lives on.
 */
class MlKitInkEngine private constructor(private val context: Context, private val executor: Executor) : InkEngine {

    override fun download(language: String, done: (InkFailure?) -> Unit) = guarded({ done(InkFailure.OTHER) }) {
        val model = model(language) ?: return@guarded done(InkFailure.OTHER)
        val models = RemoteModelManager.getInstance()
        models.isModelDownloaded(model).addOnCompleteListener(executor) { here ->
            guarded({ done(InkFailure.OTHER) }) {
                when {
                    here.isSuccessful && here.result == true -> done(null)
                    // Without a connection the library waits for one and says nothing.
                    !connected() -> done(InkFailure.DOWNLOAD)
                    else -> models.download(model, DownloadConditions.Builder().build())
                        .addOnCompleteListener(executor) { done(if (it.isSuccessful) null else InkFailure.DOWNLOAD) }
                }
            }
        }
    }

    override fun recognize(language: String, lines: List<InkLine>, done: (List<String>?, InkFailure?) -> Unit) =
        guarded({ done(null, InkFailure.OTHER) }) {
            val model = model(language) ?: return@guarded done(null, InkFailure.OTHER)
            RemoteModelManager.getInstance().isModelDownloaded(model).addOnCompleteListener(executor) { here ->
                if (here.isSuccessful && here.result == false) return@addOnCompleteListener done(null, InkFailure.MISSING)
                guarded({ done(null, InkFailure.OTHER) }) {
                    val recognizer = DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).setMaxResultCount(1).build())
                    next(recognizer, lines, ArrayList(), done)
                }
            }
        }

    /** The library reads one line at a time. It is told what stands before the line, which helps with the first word. */
    private fun next(recognizer: DigitalInkRecognizer, lines: List<InkLine>, texts: ArrayList<String>, done: (List<String>?, InkFailure?) -> Unit) {
        if (texts.size == lines.size) {
            recognizer.close()
            return done(texts, null)
        }
        val line = lines[texts.size]
        val ink = Ink.builder()
        for (points in line.strokes) {
            val stroke = Ink.Stroke.builder()
            for (i in points.indices step 2) stroke.addPoint(Ink.Point.create(points[i], points[i + 1]))
            ink.addStroke(stroke.build())
        }
        val before = texts.lastOrNull()?.takeIf { it.isNotEmpty() }?.let { "$it ".takeLast(PRE_CONTEXT) } ?: ""
        val around = RecognitionContext.builder().setPreContext(before).setWritingArea(WritingArea(line.width, line.height)).build()
        recognizer.recognize(ink.build(), around).addOnCompleteListener(executor) { read ->
            if (!read.isSuccessful) {
                recognizer.close()
                return@addOnCompleteListener done(null, InkFailure.OTHER)
            }
            guarded({ done(null, InkFailure.OTHER) }) {
                texts += read.result.candidates.firstOrNull()?.text?.trim() ?: ""
                next(recognizer, lines, texts, done)
            }
        }
    }

    private fun model(language: String): DigitalInkRecognitionModel? =
        DigitalInkRecognitionModelIdentifier.fromLanguageTag(language)?.let { DigitalInkRecognitionModel.builder(it).build() }

    private fun connected(): Boolean {
        val network = context.getSystemService(ConnectivityManager::class.java)
        return network.getNetworkCapabilities(network.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
    }

    /** The library must never take the app down with it, whatever is wrong with it on some phone. */
    private inline fun guarded(failed: () -> Unit, block: () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            failed()
        } catch (e: LinkageError) {
            failed()
        }
    }

    companion object {
        /** As many characters as the library looks at. */
        private const val PRE_CONTEXT = 20
        private const val CODE = "libdigitalink.so"
        /** Where the library keeps its languages, and how the files begin in which it notes what it has. */
        private const val LANGUAGES = "mlkit_digital_ink_recognition"
        private const val NOTES = "gms_icing_mdd_"
        private var begun = false

        /**
         * Deletes the languages. The library has a call for that, but it strikes them from its list first and gets to the
         * files later: of 25 MB, all was still there after two minutes and 4 MB after seven. Here its list goes with the
         * files, which is safe only while the library is not running.
         */
        fun clear(context: Context) {
            if (begun) return
            val languages = File(context.filesDir, LANGUAGES)
            if (!languages.exists()) return
            for (name in File(context.dataDir, "shared_prefs").list().orEmpty()) {
                if (name.startsWith(NOTES)) context.deleteSharedPreferences(name.substringBefore(".xml"))
            }
            context.filesDir.listFiles { file -> file.name.startsWith(NOTES) }.orEmpty().forEach { it.delete() }
            languages.deleteRecursively()
        }

        /** Starts the library, or returns null where the app carries no code for this phone's processor. */
        fun start(context: Context, executor: Executor): MlKitInkEngine? {
            if (!File(context.applicationInfo.nativeLibraryDir, CODE).isFile) return null
            return try {
                // Their own entries in the manifest are taken out (AndroidManifest.xml), so that they start here and not with the app.
                if (!begun) {
                    WorkManager.initialize(context.applicationContext, Configuration.Builder().build())
                    MlKit.initialize(context.applicationContext)
                }
                begun = true
                MlKitInkEngine(context.applicationContext, executor)
            } catch (e: Exception) {
                null
            } catch (e: LinkageError) {
                null
            }
        }
    }
}
