package com.myanimetierlist.app.widgets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.ListView;
import android.widget.TextView;
import androidx.work.Configuration;
import androidx.work.WorkManager;
import com.myanimetierlist.app.R;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

/**
 * Builds every widget as the home screen would. With PICTURES=folder set it also saves what each looks like; the
 * pictures in res/drawable-nodpi (shown when choosing a widget) were made that way.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36, qualifiers = "w411dp-h891dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class WidgetLooksTest {

    private static final String[] TITLES = { "Starfall Academy", "The Lighthouse at the End of the Winter Sea", "Clockwork Garden", "Paper Dragons", "Midnight Bakery", "Ninth Orbit", "Riverside Detectives", "Song of Embers" };
    private static final String[] ABOUT = { "TV · 2024 · 12 episodes · 4h 48m", "Movie · 2023 · 1h 52m", "TV · 2021 · 24 episodes · 9h 36m" };
    private static final int[][] COLORS = { { 0xff3b5bdb, 0xff1d1640 }, { 0xffe8590c, 0xff5f1d3a }, { 0xff2b8a3e, 0xff12302a }, { 0xffc2255c, 0xff3b1553 }, { 0xfff59f00, 0xff7a2e0e }, { 0xff1098ad, 0xff14213d }, { 0xff7048e8, 0xff241047 }, { 0xffe03131, 0xff2b0f16 } };

    private Context context;
    private String picture = "";

    private static String url(int i) {
        return "https://cdn.myanimelist.net/images/" + i + ".jpg";
    }

    private static JSONObject show(int i) throws Exception {
        return new JSONObject().put("id", String.valueOf(i + 1)).put("title", TITLES[i]).put("img", url(i)).put("about", ABOUT[i % ABOUT.length]);
    }

    private static JSONArray shows(int from, int count) throws Exception {
        JSONArray all = new JSONArray();
        for (int i = 0; i < count; i++) all.put(show((from + i) % TITLES.length));
        return all;
    }

    private static JSONObject airs(int episode, double days) throws Exception {
        return new JSONObject().put("episode", episode).put("at", System.currentTimeMillis() + (long) (days * WidgetStateTest.DAY));
    }

    private static JSONObject lists() throws Exception {
        JSONArray watching = new JSONArray()
            .put(show(0).put("progress", 8).put("episodes", 12).put("next", airs(11, 2)))
            .put(show(1).put("progress", 24).put("episodes", 24))
            .put(show(2).put("progress", 5).put("episodes", 13).put("next", airs(6, 1.3)))
            .put(show(3).put("progress", 130));
        JSONArray rows = new JSONArray();
        String[][] tiers = { { "S", "#ff7f7f" }, { "A", "#ffbf7f" }, { "B", "#ffdf7f" }, { "C", "#bfff7f" } };
        int[] count = { 4, 9, 6, 0 };
        for (int i = 0; i < tiers.length; i++) rows.put(new JSONObject().put("name", tiers[i][0]).put("color", tiers[i][1]).put("count", count[i]).put("items", shows(i * 3, Math.min(12, count[i]))));
        JSONArray stats = new JSONArray();
        String[][] numbers = { { "Completed", "214" }, { "Episodes", "4,318" }, { "Watch time", "71d 20h" }, { "Avg. score", "7.8" } };
        for (String[] n : numbers) stats.put(new JSONObject().put("label", n[0]).put("value", n[1]));
        return new JSONObject().put("account", new JSONObject("{id:'a',mal:true,ani:false}")).put("watching", watching).put("queued", true).put("upnext", shows(4, 4))
            .put("tiers", new JSONObject().put("title", "My tier list").put("rows", rows)).put("stats", stats)
            .put("discover", new JSONArray().put(show(5).put("why", "Because you like Starfall Academy").put("about", "2024 · Adventure · Sci-Fi")).put(show(6)));
    }

    @Before
    public void fill() throws Exception {
        context = RuntimeEnvironment.getApplication();
        // The home screen's part of a tap only: nothing is sent in these tests.
        if (!WorkManager.isInitialized()) WorkManager.initialize(context, new Configuration.Builder().setExecutor((run) -> {}).build());
        JSONObject lists = lists();
        WidgetStore.change(context, (s) -> { s.set(lists, System.currentTimeMillis()); return true; });
        for (int i = 0; i < COLORS.length; i++) {
            Bitmap cover = Bitmap.createBitmap(300, 426, Bitmap.Config.ARGB_8888);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setShader(new LinearGradient(0, 0, 300, 426, COLORS[i][0], COLORS[i][1], Shader.TileMode.CLAMP));
            Canvas canvas = new Canvas(cover);
            canvas.drawPaint(paint);
            paint.setShader(null);
            paint.setColor(0x33ffffff);
            canvas.drawCircle(90 + i * 17, 130, 70, paint);
            WidgetImages.save(cover, WidgetImages.file(context, url(i)));
        }
    }

    /** The widget `w` x `h` dp, its list filled like the home screen fills it. */
    private View draw(Widgets.Kind kind, int w, int h) throws Exception {
        Bundle options = new Bundle();
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w);
        options.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h);
        AppWidgetManager.getInstance(context).updateAppWidgetOptions(7, options);
        FrameLayout home = new FrameLayout(context);
        View view = WidgetViews.of(context, kind, 7, options, WidgetStore.read(context)).apply(context, home);
        home.addView(view);
        if (kind.list) {
            WidgetRows.Rows rows = new WidgetRows.Rows(context, kind, 7);
            rows.load(options);
            ListView list = view.findViewById(R.id.list);
            list.setAdapter(new BaseAdapter() {
                @Override public int getCount() { return rows.getCount(); }
                @Override public Object getItem(int i) { return i; }
                @Override public long getItemId(int i) { return rows.getItemId(i); }
                @Override public View getView(int i, View old, ViewGroup parent) { return rows.getViewAt(i).apply(context, parent); }
            });
        }
        float d = context.getResources().getDisplayMetrics().density;
        home.measure(View.MeasureSpec.makeMeasureSpec(Math.round(w * d), View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(Math.round(h * d), View.MeasureSpec.EXACTLY));
        home.layout(0, 0, home.getMeasuredWidth(), home.getMeasuredHeight());
        save(home, picture + kind.name().toLowerCase());
        return home;
    }

    private void save(View view, String name) throws Exception {
        String folder = System.getenv("PICTURES");
        if (folder == null) return;
        boolean night = (context.getResources().getConfiguration().uiMode & 32) != 0;
        Bitmap picture = Bitmap.createBitmap(view.getWidth(), view.getHeight(), Bitmap.Config.ARGB_8888);
        view.draw(new Canvas(picture));
        try (FileOutputStream out = new FileOutputStream(new File(folder, name + (night ? "-night" : "") + ".png"))) {
            picture.compress(Bitmap.CompressFormat.PNG, 100, out);
        }
    }

    private void all() throws Exception {
        View watching = draw(Widgets.Kind.WATCHING, 340, 250);
        ListView list = watching.findViewById(R.id.list);
        assertEquals(4, list.getCount());
        assertEquals("2 new", this.<TextView>in(list, 0, R.id.chip).getText().toString());
        assertEquals("Episode 8 of 12", this.<TextView>in(list, 0, R.id.line).getText().toString());
        assertEquals("+1", this.<TextView>in(list, 0, R.id.button).getText().toString());
        assertEquals("Finish", this.<TextView>in(list, 1, R.id.button).getText().toString());
        assertTrue(this.<TextView>in(list, 2, R.id.line).getText().toString().startsWith("Episode 5 of 13 · episode 6 "));
        assertEquals("the next one is not out", View.GONE, in(list, 2, R.id.button).getVisibility());
        draw(Widgets.Kind.ONE, 165, 180);
        ListView next = child(draw(Widgets.Kind.NEXT, 340, 290), R.id.list);
        assertEquals("Start watching", this.<TextView>in(next, 0, R.id.button).getText().toString());
        assertEquals("2", this.<TextView>in(next, 1, R.id.place).getText().toString());
        assertEquals(ABOUT[2], this.<TextView>in(next, 1, R.id.line).getText().toString());
        assertEquals(4 + 1 + 4, this.<ListView>child(draw(Widgets.Kind.BOTH, 340, 440), R.id.list).getCount());
        assertEquals(2, this.<ListView>child(draw(Widgets.Kind.EPISODES, 340, 180), R.id.list).getCount());
        assertEquals(4, this.<ListView>child(draw(Widgets.Kind.TIERS, 340, 300), R.id.list).getCount());
        draw(Widgets.Kind.DISCOVER, 340, 150);
        picture = "small-";
        for (Widgets.Kind kind : Widgets.Kind.values()) draw(kind, 190, kind == Widgets.Kind.STATS ? 60 : 200);
        assertEquals("no room for covers", View.GONE, in(child(draw(Widgets.Kind.WATCHING, 190, 200), R.id.list), 0, R.id.picture).getVisibility());
        picture = "low-";
        draw(Widgets.Kind.STATS, 300, 52);
        picture = "tall-";
        draw(Widgets.Kind.STATS, 180, 150);
        picture = "";
        draw(Widgets.Kind.STATS, 340, 76);
        WidgetStatus status = Robolectric.buildActivity(WidgetStatus.class, WidgetStatus.of(context, "1")).setup().get();
        View window = status.getWindow().getDecorView();
        window.measure(View.MeasureSpec.makeMeasureSpec(1080, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(2600, View.MeasureSpec.AT_MOST));
        window.layout(0, 0, window.getMeasuredWidth(), window.getMeasuredHeight());
        save(window, "status");
    }

    private <T extends View> T child(View of, int id) {
        return of.findViewById(id);
    }

    private <T extends View> T in(ListView list, int row, int id) {
        return list.getAdapter().getView(row, null, list).findViewById(id);
    }

    @Test
    public void byDay() throws Exception { all(); }

    @Test
    @Config(qualifiers = "w411dp-h891dp-night-xxhdpi")
    public void byNight() throws Exception { all(); }

    @Test
    @Config(sdk = 26)
    public void onTheOldestAndroid() throws Exception { all(); }

    @Test
    public void saysWhatToDoWhileEmpty() throws Exception {
        context.getFileStreamPath("widgets.json").delete();
        for (Widgets.Kind kind : Widgets.Kind.values()) {
            TextView empty = child(draw(kind, 340, 200), R.id.empty);
            assertEquals(View.VISIBLE, empty.getVisibility());
            assertEquals("Open the app once to fill this widget", empty.getText().toString());
        }
    }

    @Test
    public void everyListCanBeRefreshedAndSaysSo() throws Exception {
        for (Widgets.Kind kind : Widgets.Kind.values()) {
            if (!kind.list) continue;
            assertEquals(View.VISIBLE, draw(kind, 340, 200).findViewById(R.id.refresh).getVisibility());
            assertTrue(this.<TextView>child(draw(kind, 340, 200), R.id.read).getText().toString().startsWith("Updated "));
        }
        new WidgetTap.Receiver().onReceive(context, new Intent().putExtra("do", "refresh").putExtra("id", "").putExtra("kind", ""));
        View next = draw(Widgets.Kind.NEXT, 340, 200);
        assertEquals(View.GONE, next.findViewById(R.id.refresh).getVisibility());
        assertEquals(View.VISIBLE, next.findViewById(R.id.turning).getVisibility());
        WidgetStore.change(context, (s) -> { s.read(0, false); return true; });
        assertEquals("Could not refresh", this.<TextView>child(draw(Widgets.Kind.NEXT, 340, 200), R.id.read).getText().toString());
    }

    @Test
    public void aTapOnARowCountsAnEpisode() {
        Robolectric.buildActivity(WidgetTap.class, WidgetTap.fill("count", "1")).create();
        assertEquals(9, WidgetStore.read(context).watching("1").optInt("progress"));
        Robolectric.buildActivity(WidgetTap.class, WidgetTap.fill("start", "5")).create();
        assertNotNull(WidgetStore.read(context).watching("5"));
        new WidgetTap.Receiver().onReceive(context, new Intent().putExtra("do", "later").putExtra("id", "6").putExtra("kind", ""));
        assertEquals(1, WidgetStore.read(context).list("discover").length());
    }

    @Test
    public void aTapOpensTheAppAtTheShow() {
        WidgetTap tap = Robolectric.buildActivity(WidgetTap.class, WidgetTap.fill("show", "5")).create().get();
        Intent opened = Shadows.shadowOf(tap).getNextStartedActivity();
        assertTrue(opened.getDataString().startsWith("com.myanimetierlist.app://open?show=5&t="));
        assertTrue(tap.isFinishing());
    }

    @Test
    public void theSmallWindowChangesEpisodeAndStatus() {
        WidgetStatus window = Robolectric.buildActivity(WidgetStatus.class, WidgetStatus.of(context, "1")).setup().get();
        window.findViewById(R.id.more).performClick();
        window.findViewById(R.id.more).performClick();
        assertEquals(10, WidgetStore.read(context).watching("1").optInt("progress"));
        assertFalse("episode 11 is not out", window.findViewById(R.id.more).isEnabled());
        window.findViewById(R.id.less).performClick();
        assertEquals("Episode 9 of 12", window.<TextView>findViewById(R.id.line).getText().toString());
        window.findViewById(R.id.st_on_hold).performClick();
        assertTrue(window.isFinishing());
        assertEquals("on_hold", WidgetStore.read(context).unsent().optString("status"));
        assertEquals(9, WidgetStore.read(context).unsent().optInt("progress"));
    }
}
