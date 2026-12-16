package com.nevermap.app;

import java.net.URI;

public final class AppPolicy {
    public static final String ORIGIN = "https://never-map-0411yiang0411.pages.dev";
    public static final String LEGACY_ORIGIN = "https://never-map.never-map-0411yiang0411.workers.dev";
    public static final String HOME = ORIGIN + "/?app=android";
    public static final String REPOSITORY = "https://github.com/0411yiang0411-dev/never-map";
    public static final int MAX_EXPORT_BYTES = 32 * 1024 * 1024;
    private static final String BUILTIN = "/__never_map__/editor.html";
    private static final java.util.regex.Pattern ASSET = java.util.regex.Pattern.compile(
        "/(?:assets/[A-Za-z0-9_-][A-Za-z0-9_.-]*\\.(?:js|css|woff2)|fonts/[A-Za-z0-9_-]+/[A-Za-z0-9_-][A-Za-z0-9_.-]*\\.woff2)");
    private AppPolicy() {}

    /** Web storage belongs to the origin. Never change it while recovering a failed load. */
    public static String editorUrl(String value, boolean builtin) {
        if (!isAppUrl(value)) return null;
        URI uri = URI.create(value);
        String path = uri.getRawPath();
        if (!(path.isEmpty() || path.equals("/") || path.equals("/index.html") || path.equals(BUILTIN))) return null;
        String origin = "never-map-0411yiang0411.pages.dev".equalsIgnoreCase(uri.getHost()) ? ORIGIN : LEGACY_ORIGIN;
        return origin + (builtin ? BUILTIN : "/")
            + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery())
            + (uri.getRawFragment() == null ? "" : "#" + uri.getRawFragment());
    }
    public static boolean isBuiltin(String value) {
        return isAppUrl(value) && BUILTIN.equals(URI.create(value).getRawPath());
    }

    /** GET-only allowlist. Never serve a credentialed endpoint or installer from APK assets. */
    public static String editorAsset(String method, String url, boolean mainFrame) {
        if (!"GET".equals(method) || !isAppUrl(url)) return null;
        URI uri = URI.create(url);
        String path = uri.getRawPath();
        if (mainFrame) return BUILTIN.equals(path) ? "index.html" : null;
        if (uri.getRawQuery() != null || !ASSET.matcher(path).matches()) return null;
        return path.substring(1);
    }
    public static boolean isAppUrl(String value) {
        try {
            URI uri = new URI(value);
            return "https".equalsIgnoreCase(uri.getScheme()) && ("never-map-0411yiang0411.pages.dev".equalsIgnoreCase(uri.getHost()) || "never-map.never-map-0411yiang0411.workers.dev".equalsIgnoreCase(uri.getHost())) && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
        } catch (Exception ignored) { return false; }
    }
    public static String alternateUrl(String value) {
        if (!isAppUrl(value)) return null;
        URI uri=URI.create(value);
        String origin="never-map-0411yiang0411.pages.dev".equalsIgnoreCase(uri.getHost()) ? LEGACY_ORIGIN : ORIGIN;
        return origin+(uri.getRawPath().isEmpty()?"/":uri.getRawPath())+(uri.getRawQuery()==null?"":"?"+uri.getRawQuery())+(uri.getRawFragment()==null?"":"#"+uri.getRawFragment());
    }
    public static boolean isExternalHttps(String value) {
        try { URI uri = new URI(value); return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null; } catch (Exception ignored) { return false; }
    }
    public static String fileName(String input) {
        String safe = input == null ? "never-map.excalidraw" : input.replace('\\','/');
        safe = safe.substring(safe.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "_");
        if (safe.trim().isEmpty() || safe.equals(".") || safe.equals("..")) safe = "never-map.excalidraw";
        return safe.length() > 120 ? safe.substring(safe.length() - 120) : safe;
    }
}
