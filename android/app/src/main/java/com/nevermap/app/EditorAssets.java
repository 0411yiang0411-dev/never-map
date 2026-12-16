package com.nevermap.app;

import android.content.res.AssetManager;
import android.webkit.ServiceWorkerClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** The same immutable files may be requested by WebView or by a previously installed SW.
 * Only holds application resources; the process-wide service worker must not retain an Activity. */
final class EditorAssets extends ServiceWorkerClient {
    private final AssetManager assets;

    EditorAssets(AssetManager assets) { this.assets = assets; }

    @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
        String path = AppPolicy.editorAsset(request.getMethod(), request.getUrl().toString(), request.isForMainFrame());
        if (path == null) return null;
        try {
            InputStream stream = assets.open("editor/" + path, AssetManager.ACCESS_STREAMING);
            boolean font = path.endsWith(".woff2");
            String type = font ? "font/woff2" : path.endsWith(".css") ? "text/css"
                    : path.endsWith(".js") ? "text/javascript" : "text/html";
            Map<String,String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Referrer-Policy", "no-referrer");
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("X-Frame-Options", "DENY");
            return new WebResourceResponse(type, font ? null : "UTF-8", 200, "OK", headers, stream);
        } catch (IOException missing) {
            // New web release: let Chromium fetch any previously unseen content hashes.
            return null;
        }
    }
}
