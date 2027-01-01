package koda.mobile

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.util.zip.ZipFile

// Read only the two music metadata categories. Archive paths never become file paths.
internal object SpotifyFiles {
    private const val MB = 1024 * 1024
    private val wanted = Regex("""(?:Playlists?(?:[ _-]?\d+)?|Your[ _]?Library)\.json""", RegexOption.IGNORE_CASE)

    fun read(source: InputStream, cache: File, emit: (String, String) -> Unit) {
        val input = source.buffered()
        input.mark(4)
        val zipped = input.read() == 80 && input.read() == 75
        input.reset()
        var remaining = 16 * MB
        val buffer = ByteArray(32768)
        fun include(name: String, stream: InputStream) {
            val bytes = ByteArrayOutputStream()
            while (true) {
                val n = stream.read(buffer)
                if (n < 0) break
                remaining -= n
                require(remaining >= 0)
                bytes.write(buffer, 0, n)
            }
            emit(name, bytes.toString("UTF-8"))
        }
        if (!zipped) return include("Playlist.json", input)
        // ZipFile avoids inflating unrelated files, including search and listening history.
        val file = File.createTempFile("koda-import-", ".zip", cache)
        try {
            file.outputStream().use { out ->
                var total = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    total += n
                    require(total <= 128 * MB)
                    out.write(buffer, 0, n)
                }
            }
            ZipFile(file).use { zip ->
                require(zip.size() <= 4096)
                var matches = 0
                for (entry in zip.entries()) {
                    val name = entry.name.substringAfterLast('/')
                    if (entry.isDirectory || !wanted.matches(name)) continue
                    require(++matches <= 256 && entry.size <= remaining)
                    zip.getInputStream(entry).use { include(name, it) }
                }
                require(matches > 0)
            }
        } finally {
            file.delete()
        }
    }
}
