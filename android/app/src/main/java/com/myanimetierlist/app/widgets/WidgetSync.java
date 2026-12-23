package com.myanimetierlist.app.widgets;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.myanimetierlist.app.R;
import java.io.IOException;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sends what was changed on a widget to the person's lists, then reads what they are watching, then gets the covers.
 * Android runs it when there is a connection, also with the app closed, and again later when it did not work.
 */
public class WidgetSync extends Worker {

    private static final String NOW = "widgets-now";
    private static final String REGULARLY = "widgets-regularly";
    private static final String REFRESH = "refresh";

    public WidgetSync(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    private static Constraints online() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    /** Soon: a moment is left for a second tap, so counting three episodes is one change. */
    static void soon(Context context, boolean refresh) {
        WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, new OneTimeWorkRequest.Builder(WidgetSync.class)
            .setConstraints(online()).setInitialDelay(refresh ? 0 : 1200, TimeUnit.MILLISECONDS)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setInputData(new Data.Builder().putBoolean(REFRESH, refresh).build()).build());
    }

    static void regularly(Context context, boolean on) {
        WorkManager works = WorkManager.getInstance(context);
        if (!on) { works.cancelUniqueWork(REGULARLY); return; }
        works.enqueueUniquePeriodicWork(REGULARLY, ExistingPeriodicWorkPolicy.KEEP, new PeriodicWorkRequest.Builder(WidgetSync.class, 2, TimeUnit.HOURS)
            .setConstraints(online()).setInputData(new Data.Builder().putBoolean(REFRESH, true).build()).build());
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        boolean ok = run(context, new WidgetApi(context), getInputData().getBoolean(REFRESH, false));
        Widgets.drawAll(context);
        if (WidgetImages.load(context, covers(WidgetStore.read(context)))) Widgets.drawAll(context);
        return ok || getRunAttemptCount() > 6 ? Result.success() : Result.retry();
    }

    /** False when it is worth trying again. One at a time, so changes arrive in the order they were made. */
    static synchronized boolean run(Context context, WidgetApi api, boolean refresh) {
        try {
            for (int i = 0; i < 60; i++) { // each round sends one change
                WidgetState state = WidgetStore.read(context);
                JSONObject edit = state.canEdit() ? state.unsent() : null;
                if (edit == null) break;
                if (!send(context, api, state, edit)) return false;
            }
            WidgetState state = WidgetStore.read(context);
            if (refresh && state.onMal() && state.problem().isEmpty()) {
                String account = state.account();
                WidgetApi.Answer answer = api.get("/api/mal?me=1&status=watching");
                if (answer.code == 401) { loggedOut(context); return true; }
                JSONArray items = answer.body.optJSONArray("items");
                if (answer.code != 200 || items == null) return false;
                WidgetStore.change(context, (s) -> { if (s.account().equals(account)) s.refresh(items); return true; });
            }
            return true;
        } catch (IOException e) {
            return false; // no connection after all
        } catch (JSONException e) {
            return true;
        }
    }

    private static boolean send(Context context, WidgetApi api, WidgetState state, JSONObject edit) throws IOException, JSONException {
        JSONObject body = new JSONObject().put("id", edit.getString("id"));
        for (String key : new String[] { "status", "progress" }) if (edit.has(key)) body.put(key, edit.get(key));
        // Saving a suggestion never changes a show that is on the list already.
        if (edit.optBoolean("later")) body.put("onlyIfMissing", true);
        if (state.onAni()) body.put("ani", true);
        JSONObject show = state.watching(edit.getString("id"));
        if (show != null && show.optInt("episodes") > 0) body.put("episodes", show.optInt("episodes"));
        WidgetApi.Answer answer = api.post("/api/mallist", body);
        if (answer.code == 401) { loggedOut(context); return true; }
        if (answer.code >= 500 || answer.code == 429) return false;
        // AniList alone, and it has the show in parts: the page knows how, and does it when the app opens.
        boolean app = answer.code != 200 || (!state.onMal() && "later".equals(answer.body.optString("ani")));
        long n = edit.getLong("n");
        WidgetStore.change(context, (s) -> { s.mark(n, app ? "app" : "sent"); return true; });
        return true;
    }

    /** What was not sent stays, for the app to send once the person has logged in again. */
    private static void loggedOut(Context context) {
        WidgetStore.change(context, (s) -> {
            s.problem(context.getString(R.string.widget_log_in));
            for (JSONObject edit; (edit = s.unsent()) != null;) s.mark(edit.getLong("n"), "app");
            return true;
        });
    }

    static Set<String> covers(WidgetState state) {
        Set<String> urls = new LinkedHashSet<>();
        for (String name : new String[] { "watching", "upnext", "discover" }) add(urls, state.list(name));
        JSONObject tiers = state.data().optJSONObject("tiers");
        JSONArray rows = tiers == null ? null : tiers.optJSONArray("rows");
        for (int i = 0; rows != null && i < rows.length(); i++) add(urls, rows.optJSONObject(i).optJSONArray("items"));
        return urls;
    }

    private static void add(Set<String> urls, JSONArray shows) {
        for (int i = 0; shows != null && i < shows.length(); i++) {
            String url = shows.optJSONObject(i).optString("img");
            if (!url.isEmpty()) urls.add(url);
        }
    }
}
