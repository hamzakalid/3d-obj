package city.anytown;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** The files of the game under an address of their own, as a web server would give them. Knows nothing of Android, so that it can be tested anywhere. */
final class Files {
    static final String HOST = "appassets.androidplatform.net"; // set aside by Android for exactly this: https without any server
    static final String PAGE = "https://" + HOST + "/index.html";

    interface Source { InputStream open(String name) throws IOException; }
    static final class Answer {
        final int status; final String type, charset; final InputStream body;
        Answer(int status, String type, String charset, InputStream body) { this.status = status; this.type = type; this.charset = charset; this.body = body; }
    }

    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        String[] all = {"html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "txt", "text/plain", "webp", "image/webp", "png", "image/png", "jpg", "image/jpeg", "svg", "image/svg+xml", "woff2", "font/woff2", "wasm", "application/wasm"};
        for (int i = 0; i < all.length; i += 2) TYPES.put(all[i], all[i + 1]);
    }

    static String type(String name) { String known = TYPES.get(name.substring(name.lastIndexOf('.') + 1)); return known == null ? "application/octet-stream" : known; }
    static boolean words(String type) { return type.startsWith("text/") || type.equals("application/json") || type.equals("image/svg+xml"); }

    /** The file behind the path of an address (without what follows the question mark); null when it leads elsewhere. */
    static String name(String path) {
        if (path == null || !path.startsWith("/")) return null;
        String name = path.equals("/") ? "index.html" : path.substring(1);
        for (String part : name.split("/", -1)) if (part.isEmpty() || part.equals(".") || part.equals("..")) return null;
        return name;
    }

    /** Never null: what is not there is said to be missing, and nothing goes on to the network. */
    static Answer answer(String method, String path, Source source) {
        String name = name(path);
        if (name != null && method.equals("GET")) try { String type = type(name); return new Answer(200, type, words(type) ? "utf-8" : null, source.open(name)); } catch (IOException missing) { /* below */ }
        return new Answer(404, "text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
    }

    private Files() { }
}
