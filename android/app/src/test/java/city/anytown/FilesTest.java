package city.anytown;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.io.ByteArrayInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import org.junit.Test;

public class FilesTest {
    private static final Files.Source ONE = name -> { if (name.equals("index.html") || name.equals("city/cars/models.paks")) return new ByteArrayInputStream(new byte[] {1, 2, 3}); throw new FileNotFoundException(name); };

    @Test public void findsWhatIsThere() throws IOException {
        Files.Answer page = Files.answer("GET", "/", ONE), cars = Files.answer("GET", "/city/cars/models.paks", ONE);
        assertEquals(200, page.status); assertEquals("text/html", page.type); assertEquals("utf-8", page.charset); assertEquals(3, page.body.readAllBytes().length);
        assertEquals(200, cars.status); assertEquals("application/octet-stream", cars.type); assertNull(cars.charset);
    }
    @Test public void saysWhatIsMissing() throws IOException {
        for (String path : new String[] {"/boss/about", "/../secret", "/a//b", "/.", "", null}) { Files.Answer a = Files.answer("GET", path, ONE); assertEquals(404, a.status); assertEquals(0, a.body.readAllBytes().length); }
        assertEquals(404, Files.answer("POST", "/index.html", ONE).status);
    }
    @Test public void scriptsAreScripts() { assertEquals("text/javascript", Files.type("assets/main-abc.js")); assertEquals("font/woff2", Files.type("a.b/c.woff2")); assertEquals("application/octet-stream", Files.type("data/body.pak")); }
}
