package com.myanimetierlist.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.text.format.DateUtils;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import com.myanimetierlist.app.R;
import org.json.JSONArray;
import org.json.JSONObject;

/** What each widget looks like. The rows of the lists are in WidgetRows. */
final class WidgetViews {

    private WidgetViews() {}

    static RemoteViews of(Context context, Widgets.Kind kind, int widget, Bundle options, WidgetState state) {
        switch (kind) {
            case ONE: return one(context, options, state);
            case DISCOVER: return discover(context, options, state);
            case STATS: return stats(context, options, state);
            default: return list(context, kind, widget, state);
        }
    }

    private static RemoteViews list(Context context, Widgets.Kind kind, int widget, WidgetState state) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_list);
        String title = kind == Widgets.Kind.TIERS && state.data().optJSONObject("tiers") != null ? state.data().optJSONObject("tiers").optString("title") : "";
        views.setTextViewText(R.id.title, title.isEmpty() ? context.getString(kind.title) : title);
        views.setOnClickPendingIntent(R.id.title, WidgetTap.app(context, "view", kind.view));
        views.setOnClickPendingIntent(R.id.tile, WidgetTap.app(context, "view", kind.view));
        views.setImageViewResource(R.id.tile, kind.icon);
        long now = System.currentTimeMillis();
        boolean turning = state.refreshing(now);
        views.setViewVisibility(R.id.turning, turning ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.refresh, state.canEdit() && !turning ? View.VISIBLE : View.GONE);
        text(views, R.id.read, turning ? context.getString(R.string.widget_refreshing) : state.failed() ? context.getString(R.string.widget_failed)
            : state.canEdit() && state.readAt() > 0 ? context.getString(R.string.widget_read, clock(context, state.readAt(), now)) : "");
        views.setOnClickPendingIntent(R.id.refresh, WidgetTap.quiet(context, "refresh", "", ""));
        views.setTextViewText(R.id.problem, state.problem());
        views.setViewVisibility(R.id.problem, state.problem().isEmpty() ? View.GONE : View.VISIBLE);
        views.setOnClickPendingIntent(R.id.problem, WidgetTap.app(context, "view", "library"));

        Intent rows = new Intent(context, WidgetRows.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget).putExtra("kind", kind.name());
        rows.setData(Uri.parse(rows.toUri(Intent.URI_INTENT_SCHEME))); // makes the list of each widget its own
        views.setRemoteAdapter(R.id.list, rows);
        views.setEmptyView(R.id.list, R.id.empty);
        views.setTextViewText(R.id.empty, context.getString(!state.ready() ? R.string.widget_open_once : kind == Widgets.Kind.NEXT ? R.string.widget_none_next
            : kind == Widgets.Kind.EPISODES ? R.string.widget_none_episodes : kind == Widgets.Kind.TIERS ? R.string.widget_none_tiers : R.string.widget_none_watching));
        views.setOnClickPendingIntent(R.id.empty, WidgetTap.app(context, "view", kind.view));
        views.setPendingIntentTemplate(R.id.list, WidgetTap.rows(context));
        return views;
    }

    private static void empty(Context context, RemoteViews views, WidgetState state, boolean empty, int text, String view) {
        views.setViewVisibility(R.id.content, empty ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.empty, empty ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.empty, context.getString(state.ready() ? text : R.string.widget_open_once));
        views.setOnClickPendingIntent(R.id.empty, WidgetTap.app(context, "view", view));
    }

    private static RemoteViews one(Context context, Bundle options, WidgetState state) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_one);
        JSONArray shows = state.list("watching");
        JSONObject show = shows.optJSONObject(state.turn("one", shows.length()));
        empty(context, views, state, show == null, R.string.widget_none_watching, "library");
        if (show == null) return views;
        String id = show.optString("id");
        long now = System.currentTimeMillis();
        views.setTextViewText(R.id.title, show.optString("title"));
        views.setTextViewText(R.id.line, state.problem().isEmpty() ? episodes(context, show) : state.problem());
        // Upright, a widget is as wide as its smallest width and as high as its largest height.
        int w = Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 160));
        int h = Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 180));
        float scale = Math.min(density(context), 700f / Math.max(w, h)); // a widget may only carry so many pixels
        Bitmap cover = WidgetImages.cover(context, show.optString("img"), Math.round(w * scale), Math.round(h * scale), context.getResources().getDimension(R.dimen.widget_radius) / density(context) * scale);
        if (cover == null) views.setImageViewResource(R.id.cover, R.drawable.widget_hero); else views.setImageViewBitmap(R.id.cover, cover);
        views.setOnClickPendingIntent(R.id.cover, state.canEdit() ? WidgetTap.status(context, id) : WidgetTap.app(context, "show", id));
        button(context, views, show, state.canEdit(), now);
        int left = fresh(show, now);
        text(views, R.id.chip, left > 0 ? context.getString(R.string.widget_new, left) : "");
        int all = show.optInt("episodes");
        views.setViewVisibility(R.id.bar, all > 0 ? View.VISIBLE : View.GONE);
        views.setProgressBar(R.id.bar, Math.max(1, all), Math.min(all, show.optInt("progress")), false);
        views.setOnClickPendingIntent(R.id.button, WidgetState.finished(show) ? WidgetTap.status(context, id) : WidgetTap.quiet(context, "count", id, ""));
        views.setViewVisibility(R.id.next, shows.length() > 1 ? View.VISIBLE : View.GONE);
        views.setOnClickPendingIntent(R.id.next, WidgetTap.quiet(context, "turn", "", "one"));
        return views;
    }

    private static RemoteViews discover(Context context, Bundle options, WidgetState state) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_discover);
        JSONArray shows = state.list("discover");
        JSONObject show = shows.optJSONObject(state.turn("discover", shows.length()));
        empty(context, views, state, show == null, R.string.widget_none_discover, "discover");
        if (show == null) return views;
        String id = show.optString("id");
        text(views, R.id.why, show.optString("why"));
        text(views, R.id.title, show.optString("title"));
        text(views, R.id.line, show.optString("about"));
        cover(context, views, show.optString("img"), 82, 117, 11);
        views.setViewVisibility(R.id.cover, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 340) < 260 ? View.GONE : View.VISIBLE);
        backdrop(context, views, R.id.content, show.optString("img"), Math.max(180, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 340)),
            Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 150)), context.getResources().getDimension(R.dimen.widget_radius) / density(context));
        views.setOnClickPendingIntent(R.id.content, WidgetTap.app(context, "show", id));
        views.setOnClickPendingIntent(R.id.button, WidgetTap.quiet(context, "later", id, ""));
        views.setContentDescription(R.id.button, context.getString(R.string.widget_save_about, show.optString("title")));
        views.setOnClickPendingIntent(R.id.next, WidgetTap.quiet(context, "turn", "", "discover"));
        return views;
    }

    private static final int[] VALUES = { R.id.value0, R.id.value1, R.id.value2, R.id.value3 };
    private static final int[] LABELS = { R.id.label0, R.id.label1, R.id.label2, R.id.label3 };

    private static RemoteViews stats(Context context, Bundle options, WidgetState state) {
        JSONArray stats = state.list("stats");
        int width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 340);
        int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 76);
        boolean low = height < 66;
        boolean two = width < 240 && height >= 110; // two and two when there is no room for four next to each other
        boolean narrow = width < 330 && !two;
        RemoteViews views = new RemoteViews(context.getPackageName(), two ? R.layout.widget_stats_two : R.layout.widget_stats);
        views.setViewVisibility(R.id.rest, width < 240 && !two ? View.GONE : View.VISIBLE);
        empty(context, views, state, stats.length() < VALUES.length, R.string.widget_open_once, "stats");
        for (int i = 0; i < VALUES.length && i < stats.length(); i++) {
            views.setTextViewText(VALUES[i], stats.optJSONObject(i).optString("value"));
            views.setTextViewText(LABELS[i], stats.optJSONObject(i).optString("label"));
            views.setTextViewTextSize(VALUES[i], TypedValue.COMPLEX_UNIT_SP, narrow ? 14 : low ? 16 : 18);
            views.setTextViewTextSize(LABELS[i], TypedValue.COMPLEX_UNIT_SP, narrow || low ? 10 : 11);
        }
        views.setOnClickPendingIntent(R.id.content, WidgetTap.app(context, "view", "stats"));
        return views;
    }

    // ---- parts ----

    static float density(Context context) {
        return context.getResources().getDisplayMetrics().density;
    }

    static void text(RemoteViews views, int id, String text) {
        views.setTextViewText(id, text);
        views.setViewVisibility(id, text.isEmpty() ? View.GONE : View.VISIBLE);
    }

    /** A cover `w` x `h` dp. Without its picture the grey place stays. */
    static void cover(Context context, RemoteViews views, String url, int w, int h, int radius) {
        float d = density(context);
        Bitmap cover = WidgetImages.cover(context, url, Math.round(w * d), Math.round(h * d), radius * d);
        if (cover == null) views.setImageViewResource(R.id.cover, android.R.color.transparent); else views.setImageViewBitmap(R.id.cover, cover);
    }

    /** The colours of a cover behind a card of `w` x `h` dp. Without its picture the card keeps its own. */
    static void backdrop(Context context, RemoteViews views, int card, String url, int w, int h, float radius) {
        float scale = Math.min(Math.min(density(context), 2), 700f / Math.max(w, h)); // soft anyway, and a widget may only carry so many pixels
        Bitmap back = WidgetImages.backdrop(context, url, Math.round(w * scale), Math.round(h * scale), radius * scale);
        if (back == null) views.setImageViewResource(R.id.back, android.R.color.transparent); else views.setImageViewBitmap(R.id.back, back);
        views.setInt(card, "setBackgroundResource", back == null ? R.drawable.widget_hero : 0);
    }

    /** How many episodes of a show still airing are out and not watched. */
    static int fresh(JSONObject show, long now) {
        return show.optJSONObject("next") == null || WidgetState.finished(show) ? 0 : Math.max(0, WidgetState.released(show, now) - show.optInt("progress"));
    }

    /** The time, or the day when it is longer ago. */
    private static String clock(Context context, long at, long now) {
        return DateUtils.formatDateTime(context, at, now - at < DateUtils.DAY_IN_MILLIS / 2 ? DateUtils.FORMAT_SHOW_TIME : DateUtils.FORMAT_SHOW_DATE | DateUtils.FORMAT_NO_YEAR | DateUtils.FORMAT_ABBREV_ALL);
    }

    static String episodes(Context context, JSONObject show) {
        int progress = show.optInt("progress");
        int episodes = show.optInt("episodes");
        return episodes > 0 ? context.getString(R.string.widget_episode_of, progress, episodes) : context.getString(R.string.widget_episode, progress);
    }

    /** "Episode 5 of 12", and what there is to know about the next ones. */
    static String standing(Context context, JSONObject show, long now) {
        String text = episodes(context, show);
        if (WidgetState.finished(show)) return context.getString(R.string.widget_finished);
        long[] airs = WidgetState.airs(show, now);
        if (airs == null) return text;
        return fresh(show, now) > 0 ? text : text + " · " + context.getString(R.string.widget_airs, (int) airs[0], when(context, airs[1], now));
    }

    static String when(Context context, long at, long now) {
        boolean week = at - now < 6 * DateUtils.DAY_IN_MILLIS;
        return DateUtils.formatDateTime(context, at, DateUtils.FORMAT_SHOW_TIME | (week ? DateUtils.FORMAT_SHOW_WEEKDAY : DateUtils.FORMAT_SHOW_DATE) | DateUtils.FORMAT_ABBREV_ALL);
    }

    /** "+1" while there is an episode to count, "Mark" after the last one, else nothing. */
    static void button(Context context, RemoteViews views, JSONObject show, boolean canEdit, long now) {
        boolean finished = WidgetState.finished(show);
        views.setViewVisibility(R.id.button, canEdit && (finished || WidgetState.canCount(show, now)) ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.button, context.getString(finished ? R.string.widget_finish : R.string.widget_plus_one));
        views.setContentDescription(R.id.button, context.getString(finished ? R.string.widget_finish_about : R.string.widget_plus_one_about, show.optString("title")));
    }

    static PendingIntent activity(Context context, Intent intent, int extra) {
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | extra);
    }
}
