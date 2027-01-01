import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import java.nio.charset.StandardCharsets;
import kotlin.Unit;
import koda.mobile.SpotifyFiles;

// Run against the Android build's actual Kotlin classes and kotlin-stdlib.
class SpotifyFilesTest {
    static int checks = 0;
    static void check(boolean value) {
        if (!value) throw new AssertionError("Failed check " + (checks + 1));
        checks++;
    }
    static byte[] zip(String... paths) throws Exception {
        var bytes = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(bytes)) {
            for (var path : paths) {
                zip.putNextEntry(new ZipEntry(path));
                if (path.startsWith("large/")) {
                    byte[] block = new byte[65536];
                    for (int i=0; i<=256; i++) zip.write(block);
                } else zip.write("माझी यादी".getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        return bytes.toByteArray();
    }
    static List<String> read(Path temp, byte[] bytes) throws Exception {
        List<String> names = new ArrayList<>();
        SpotifyFiles.INSTANCE.read(new ByteArrayInputStream(bytes), temp.toFile(), (name, body) -> {
            check(body.equals("माझी यादी"));
            names.add(name);
            return Unit.INSTANCE;
        });
        return names;
    }
    static void rejected(Path temp, byte[] bytes) throws Exception {
        try {
            read(temp, bytes);
            throw new AssertionError("Unexpected success");
        } catch (IllegalArgumentException | IOException expected) {
            check(temp.toFile().list().length == 0);
        }
    }
    public static void main(String[] args) throws Exception {
        Path temp = Files.createTempDirectory("koda-zip-test-");
        try {
            check(read(temp, "माझी यादी".getBytes(StandardCharsets.UTF_8)).equals(List.of("Playlist.json")));
            var result = read(temp, zip("data/Playlist_1.json", "data/Playlist2.json",
                "large/StreamingHistory0.json", "Userdata.json", "YourLibrary.json",
                "MyData/Playlist.json.exe", "searchQueries.json"));
            check(result.equals(List.of("Playlist_1.json", "Playlist2.json", "YourLibrary.json")));
            check(temp.toFile().list().length == 0);
            rejected(temp, zip("SearchQueries.json"));
            rejected(temp, zip("large/Playlist.json"));
            rejected(temp, new byte[]{80,75,3,4});
            System.out.println(checks + " archive checks passed");
        } finally {
            Files.delete(temp);
        }
    }
}
