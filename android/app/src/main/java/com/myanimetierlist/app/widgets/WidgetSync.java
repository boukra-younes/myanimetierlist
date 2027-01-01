package com.myanimetierlist.app.widgets;

import android.content.Context;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.OutOfQuotaPolicy;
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
 * Sends what was changed on a widget to the person's lists, then reads the account and the lists, then gets the covers.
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
        OneTimeWorkRequest.Builder work = new OneTimeWorkRequest.Builder(WidgetSync.class)
            .setConstraints(online()).setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .setInputData(new Data.Builder().putBoolean(REFRESH, refresh).build());
        // Somebody waits for a refresh: Android does it at once, also while it saves power (older ones would show a notification).
        if (!refresh) work.setInitialDelay(1200, TimeUnit.MILLISECONDS);
        else if (Build.VERSION.SDK_INT >= 31) work.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST);
        WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, work.build());
    }

    static void regularly(Context context, boolean on) {
        WorkManager works = WorkManager.getInstance(context);
        if (!on) { works.cancelUniqueWork(REGULARLY); return; }
        works.enqueueUniquePeriodicWork(REGULARLY, ExistingPeriodicWorkPolicy.UPDATE, new PeriodicWorkRequest.Builder(WidgetSync.class, 1, TimeUnit.HOURS)
            .setConstraints(online()).setInputData(new Data.Builder().putBoolean(REFRESH, true).build()).build());
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        // A change made right after asking for a refresh takes the place of that work, so the wish is kept with the lists.
        boolean refresh = getInputData().getBoolean(REFRESH, false) || WidgetStore.read(context).refreshing(System.currentTimeMillis());
        boolean ok = run(context, new WidgetApi(context), refresh);
        if (!ok && refresh) WidgetStore.change(context, (s) -> { s.read(0, false); return true; });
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
            if (refresh && state.canEdit() && state.problem().isEmpty()) {
                WidgetApi.Answer answer = api.get("/api/mal?widgets=1");
                if (answer.code == 401) { loggedOut(context); return true; }
                if (answer.code != 200 || !answer.body.has("data")) return false;
                WidgetStore.change(context, (s) -> { s.server(answer.body, System.currentTimeMillis()); return true; });
            } else if (refresh) WidgetStore.change(context, (s) -> { s.refreshing(false, 0); return true; });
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
            s.refreshing(false, 0);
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
