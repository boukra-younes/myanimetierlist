package com.myanimetierlist.app.widgets;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Shader;
import android.net.Uri;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Covers for the widgets, kept small in the app's cache. */
final class WidgetImages {

    private static final int WIDTH = 420; // enough for the widget that is one cover
    private static final Set<String> HOSTS = Set.of("cdn.myanimelist.net", "s4.anilist.co");

    private WidgetImages() {}

    private static File folder(Context context) {
        return new File(context.getCacheDir(), "widget-covers");
    }

    static File file(Context context, String url) {
        return new File(folder(context), Integer.toHexString(url.hashCode()) + "-" + url.length() + ".jpg");
    }

    /** Downloads the covers that are not here yet, and removes those no longer shown. True when something is new. */
    static boolean load(Context context, Collection<String> urls) {
        Set<String> keep = new HashSet<>();
        ExecutorService pool = Executors.newFixedThreadPool(4);
        boolean fresh = false;
        for (String url : urls) {
            File file = file(context, url);
            keep.add(file.getName());
            if (file.exists() || !allowed(url)) continue;
            fresh = true;
            pool.execute(() -> {
                try { download(url, file); } catch (IOException e) { /* its title is shown; asked again next time */ }
            });
        }
        pool.shutdown();
        try {
            if (!pool.awaitTermination(90, TimeUnit.SECONDS)) pool.shutdownNow();
        } catch (InterruptedException e) {
            pool.shutdownNow();
            Thread.currentThread().interrupt();
            return fresh;
        }
        File[] all = folder(context).listFiles();
        if (all != null) for (File file : all) if (!keep.contains(file.getName())) file.delete();
        return fresh;
    }

    private static boolean allowed(String url) {
        Uri uri = Uri.parse(url);
        return "https".equals(uri.getScheme()) && HOSTS.contains(uri.getHost());
    }

    private static void download(String url, File file) throws IOException {
        HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
        try {
            http.setConnectTimeout(8_000);
            http.setReadTimeout(12_000);
            if (http.getResponseCode() != 200) return;
            Bitmap full;
            try (InputStream in = http.getInputStream()) {
                full = BitmapFactory.decodeStream(in);
            }
            if (full != null) save(full, file);
        } finally {
            http.disconnect();
        }
    }

    static void save(Bitmap full, File file) throws IOException {
        file.getParentFile().mkdirs();
        Bitmap small = full.getWidth() <= WIDTH ? full : Bitmap.createScaledBitmap(full, WIDTH, Math.max(1, full.getHeight() * WIDTH / full.getWidth()), true);
        File part = new File(file.getPath() + ".part");
        try (FileOutputStream out = new FileOutputStream(part)) {
            small.compress(Bitmap.CompressFormat.JPEG, 88, out);
        }
        if (!part.renameTo(file)) part.delete();
    }

    /**
     * The colours of a cover as a soft, dark background of `w` x `h` pixels with round corners; white text is readable
     * on any of it. Null when the cover is not here.
     */
    static Bitmap backdrop(Context context, String url, int w, int h, float radius) {
        Bitmap small = cover(context, url, 28, Math.max(6, 28 * h / Math.max(1, w)), 0);
        if (small == null) return null;
        // Made larger in steps, which blurs it.
        for (int size = 56; size <= 224; size *= 2) small = Bitmap.createScaledBitmap(small, size, Math.max(1, size * h / Math.max(1, w)), true);
        Bitmap to = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(to);
        BitmapShader shader = new BitmapShader(small, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        Matrix fit = new Matrix();
        fit.setScale((float) w / small.getWidth(), (float) h / small.getHeight());
        shader.setLocalMatrix(fit);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        ColorMatrix vivid = new ColorMatrix();
        vivid.setSaturation(1.45f);
        paint.setColorFilter(new ColorMatrixColorFilter(vivid));
        paint.setShader(shader);
        canvas.drawRoundRect(0, 0, w, h, radius, radius, paint);
        paint.setColorFilter(null);
        paint.setShader(new LinearGradient(0, 0, w, h * .4f, 0x8c0d0b14, 0xb30d0b14, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(0, 0, w, h, radius, radius, paint);
        return to;
    }

    /** The cover cut to `w` x `h` pixels with round corners, or null when it is not here. */
    static Bitmap cover(Context context, String url, int w, int h, float radius) {
        if (url == null || url.isEmpty()) return null;
        String path = file(context, url).getPath();
        BitmapFactory.Options size = new BitmapFactory.Options();
        size.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(path, size);
        if (size.outWidth <= 0) return null;
        BitmapFactory.Options read = new BitmapFactory.Options();
        read.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(1, Math.min(size.outWidth / w, size.outHeight / h))));
        Bitmap from = BitmapFactory.decodeFile(path, read);
        if (from == null) return null;
        Bitmap to = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        float scale = Math.max((float) w / from.getWidth(), (float) h / from.getHeight());
        Matrix fit = new Matrix();
        fit.setScale(scale, scale);
        fit.postTranslate((w - from.getWidth() * scale) / 2, (h - from.getHeight() * scale) / 2);
        BitmapShader shader = new BitmapShader(from, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        shader.setLocalMatrix(fit);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        paint.setShader(shader);
        new Canvas(to).drawRoundRect(0, 0, w, h, radius, radius, paint);
        return to;
    }
}
