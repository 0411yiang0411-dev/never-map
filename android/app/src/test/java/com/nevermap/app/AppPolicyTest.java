package com.nevermap.app;
import org.junit.Test;
import static org.junit.Assert.*;
public class AppPolicyTest {
    @Test public void permitsOnlyExactHttpsOriginForAppAndSharedLinks() {
        assertTrue(AppPolicy.isAppUrl(AppPolicy.HOME));
        assertTrue(AppPolicy.isAppUrl(AppPolicy.ORIGIN + "/#share=example&canvas=main"));
        assertTrue(AppPolicy.isAppUrl(AppPolicy.LEGACY_ORIGIN + "/#canvas=main"));
        assertFalse(AppPolicy.isAppUrl("https://never-map-0411yiang0411.pages.dev.evil.example"));
        assertFalse(AppPolicy.isAppUrl("http://never-map.never-map-0411yiang0411.workers.dev"));
        assertFalse(AppPolicy.isAppUrl(AppPolicy.ORIGIN + ".evil.example"));
        assertFalse(AppPolicy.isAppUrl("https://user@never-map.never-map-0411yiang0411.workers.dev"));
        assertFalse(AppPolicy.isAppUrl(AppPolicy.ORIGIN + ":444"));
        assertFalse(AppPolicy.isAppUrl("javascript:alert(1)"));
        assertFalse(AppPolicy.isAppUrl("file:///data/data/com.nevermap.app"));
    }
    @Test public void alternateEntryPreservesCanvasAndShareButRejectsUntrustedDestinations() {
        String path="/?app=android#share=fixture%2Btoken&canvas=board-2";
        assertEquals(AppPolicy.ORIGIN+path,AppPolicy.alternateUrl(AppPolicy.LEGACY_ORIGIN+path));
        assertEquals(AppPolicy.LEGACY_ORIGIN+path,AppPolicy.alternateUrl(AppPolicy.ORIGIN+path));
        assertNull(AppPolicy.alternateUrl("https://evil.example/?app=android"));
        assertNull(AppPolicy.alternateUrl(AppPolicy.ORIGIN+":444/"));
    }
    @Test public void builtinRecoveryKeepsCurrentOriginQueryAndShareFragment() {
        for (String origin : new String[]{AppPolicy.ORIGIN, AppPolicy.LEGACY_ORIGIN}) {
            String suffix = "?app=android&v=a%2Fb#share=token%2Bfixture&canvas=work%20notes";
            String remote = origin + "/" + suffix;
            String local = AppPolicy.editorUrl(remote, true);
            assertEquals(origin + "/__never_map__/editor.html" + suffix, local);
            assertTrue(AppPolicy.isBuiltin(local));
            assertEquals(local, AppPolicy.editorUrl(local, true));
            assertEquals(remote, AppPolicy.editorUrl(local, false));
            assertEquals(local, AppPolicy.editorUrl(origin + "/index.html" + suffix, true));
            assertEquals("index.html", AppPolicy.editorAsset("GET", local, true));
            assertNull(AppPolicy.editorAsset("GET", local, false));
            assertNull(AppPolicy.editorAsset("GET", remote, true));
        }
        assertNull(AppPolicy.editorUrl("https://example.com/", true));
        assertNull(AppPolicy.editorUrl(AppPolicy.ORIGIN + "/api/status", true));
        assertNull(AppPolicy.editorUrl(AppPolicy.ORIGIN + "/connection-check.html", true));
    }
    @Test public void onlyKnownStaticTypesMayBeReadFromTheSignedPackage() {
        String asset = "/assets/index-Abc_8-34.js";
        String font = "/fonts/Assistant/Assistant-Bold.woff2";
        assertEquals(asset.substring(1), AppPolicy.editorAsset("GET", AppPolicy.ORIGIN+asset, false));
        assertEquals(font.substring(1), AppPolicy.editorAsset("GET", AppPolicy.LEGACY_ORIGIN+font, false));
        assertNull(AppPolicy.editorAsset("GET", "https://example.org"+asset, false));
        assertNull(AppPolicy.editorAsset("POST", AppPolicy.ORIGIN+asset, false));
        assertNull(AppPolicy.editorAsset("GET", AppPolicy.ORIGIN+asset, true));
        for (String path : new String[]{"/api/images/abc", "/api/canvases", "/index.html", "/offline-shell.js",
                "/native-download.js", "/assets/../hidden.js", "/assets/%2e%2e%2fhidden.js",
                "/assets/config.json", "/assets/index.js.map", "/fonts/../outside.woff2", asset+"?a=1"}) {
            assertNull(path, AppPolicy.editorAsset("GET", AppPolicy.ORIGIN + path, false));
        }
    }
    @Test public void stripsExportPathsAndControlCharacters() {
        assertEquals("drawing.excalidraw", AppPolicy.fileName("../../drawing.excalidraw"));
        assertEquals("drawing.png", AppPolicy.fileName("C:\\fakepath\\drawing.png"));
        assertEquals("never-map.excalidraw", AppPolicy.fileName(".."));
        assertEquals("a_b.png", AppPolicy.fileName("a\nb.png"));
    }
}
