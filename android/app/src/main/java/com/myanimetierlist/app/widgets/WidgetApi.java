package com.myanimetierlist.app.widgets;

import android.content.Context;
import android.webkit.CookieManager;
import com.myanimetierlist.app.R;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/** Talks to the website's server as the person logged in to the app: the page and the widgets share its cookies. */
class WidgetApi {

    static final class Answer {

        final int code;
        final JSONObject body;

        Answer(int code, JSONObject body) {
            this.code = code;
            this.body = body;
        }
    }

    private final String site;

    WidgetApi(Context context) {
        site = context.getString(R.string.site_url);
    }

    Answer get(String path) throws IOException {
        return call(path, null);
    }

    Answer post(String path, JSONObject body) throws IOException {
        return call(path, body);
    }

    private Answer call(String path, JSONObject body) throws IOException {
        CookieManager cookies = CookieManager.getInstance();
        HttpURLConnection http = (HttpURLConnection) new URL(site + path).openConnection();
        try {
            http.setConnectTimeout(10_000);
            http.setReadTimeout(25_000);
            http.setInstanceFollowRedirects(false);
            http.setRequestProperty("Accept", "application/json");
            http.setRequestProperty("Origin", site);
            String cookie = cookies.getCookie(site);
            if (cookie != null) http.setRequestProperty("Cookie", cookie);
            if (body != null) {
                http.setRequestMethod("POST");
                http.setDoOutput(true);
                http.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = http.getOutputStream()) {
                    out.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int code = http.getResponseCode();
            // The server may have renewed the MyAnimeList login; losing that would log the person out.
            for (Map.Entry<String, List<String>> header : http.getHeaderFields().entrySet()) {
                if ("set-cookie".equalsIgnoreCase(header.getKey())) for (String value : header.getValue()) cookies.setCookie(site, value);
            }
            cookies.flush();
            return new Answer(code, json(code < 400 ? http.getInputStream() : http.getErrorStream()));
        } finally {
            http.disconnect();
        }
    }

    private static JSONObject json(InputStream in) throws IOException {
        if (in == null) return new JSONObject();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[16384];
        for (int n; (n = in.read(part)) > 0;) out.write(part, 0, n);
        try {
            return new JSONObject(out.toString("UTF-8"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }
}
