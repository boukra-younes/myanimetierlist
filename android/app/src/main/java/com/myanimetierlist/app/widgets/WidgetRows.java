package com.myanimetierlist.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import com.myanimetierlist.app.R;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The rows of the widgets that are lists. */
public class WidgetRows extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Rows(getApplicationContext(), Widgets.Kind.of(intent.getStringExtra("kind")), intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0));
    }

    static final class Row {

        final String type; // "head", "watching", "next", "first", "airs" or "tier"
        final JSONObject data;
        final int place; // in the queue, from 1; 0 for the others

        Row(String type, JSONObject data, int place) {
            this.type = type;
            this.data = data;
            this.place = place;
        }
    }

    static List<Row> rows(Context context, Widgets.Kind kind, WidgetState state, boolean big, long now) {
        List<Row> rows = new ArrayList<>();
        switch (kind) {
            case WATCHING: all(rows, "watching", state.list("watching")); break;
            case NEXT:
                all(rows, "next", state.list("upnext"));
                if (big && !rows.isEmpty()) rows.set(0, new Row("first", rows.get(0).data, 1));
                break;
            case BOTH:
                all(rows, "watching", state.list("watching"));
                if (state.list("upnext").length() > 0) rows.add(head(context.getString(state.data().optBoolean("queued") ? R.string.widget_section_next : R.string.widget_section_saved)));
                all(rows, "next", state.list("upnext"));
                break;
            case EPISODES: airing(rows, state.list("watching"), now); break;
            case TIERS:
                JSONObject tiers = state.data().optJSONObject("tiers");
                JSONArray all = tiers == null ? null : tiers.optJSONArray("rows");
                boolean ranked = false;
                for (int i = 0; all != null && i < all.length(); i++) ranked |= all.optJSONObject(i).optInt("count") > 0;
                if (ranked) all(rows, "tier", all);
                break;
            default:
        }
        return rows;
    }

    private static void all(List<Row> rows, String type, JSONArray shows) {
        for (int i = 0; i < shows.length(); i++) rows.add(new Row(type, shows.optJSONObject(i), type.equals("next") ? i + 1 : 0));
    }

    private static Row head(String title) {
        try {
            return new Row("head", new JSONObject().put("title", title), 0);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Shows still airing: those with something to watch, then the others by when they air. */
    private static void airing(List<Row> rows, JSONArray shows, long now) {
        List<JSONObject> out = new ArrayList<>();
        List<JSONObject> coming = new ArrayList<>();
        for (int i = 0; i < shows.length(); i++) {
            JSONObject show = shows.optJSONObject(i);
            if (show.optJSONObject("next") == null) continue;
            if (WidgetState.canCount(show, now)) out.add(show); else if (WidgetState.airs(show, now) != null) coming.add(show);
        }
        coming.sort(Comparator.comparingLong((show) -> WidgetState.airs(show, now)[1]));
        for (JSONObject show : out) rows.add(new Row("airs", show, 0));
        for (JSONObject show : coming) rows.add(new Row("airs", show, 0));
    }

    static final class Rows implements RemoteViewsFactory {

        private final Context context;
        private final Widgets.Kind kind;
        private final int widget;
        private volatile List<Row> rows = new ArrayList<>();
        private volatile boolean canEdit;
        private volatile boolean queued;
        private volatile int covers = 5;
        private volatile int width = 300;

        Rows(Context context, Widgets.Kind kind, int widget) {
            this.context = context;
            this.kind = kind;
            this.widget = widget;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            load(AppWidgetManager.getInstance(context).getAppWidgetOptions(widget));
        }

        void load(Bundle options) {
            WidgetState state = WidgetStore.read(context);
            canEdit = state.canEdit();
            queued = state.data().optBoolean("queued");
            width = Math.max(110, options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300));
            boolean big = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 300) >= 190;
            covers = Math.max(1, (width - 20 - 13 - 44 - 26) / 43); // the edges, the tier's name, the number of others
            rows = kind == null ? new ArrayList<>() : rows(context, kind, state, big, System.currentTimeMillis());
        }

        @Override
        public void onDestroy() {}

        @Override
        public int getCount() {
            return rows.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            List<Row> all = rows;
            if (position >= all.size()) return getLoadingView();
            Row row = all.get(position);
            switch (row.type) {
                case "head": return heading(row.data);
                case "tier": return tier(row.data);
                case "first": return first(row.data);
                default: return show(row);
            }
        }

        private RemoteViews heading(JSONObject data) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_head);
            views.setTextViewText(R.id.title, data.optString("title"));
            return views;
        }

        private RemoteViews show(Row row) {
            JSONObject show = row.data;
            String id = show.optString("id");
            long now = System.currentTimeMillis();
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_show);
            WidgetViews.cover(context, views, show.optString("img"), 40, 56, 9);
            views.setViewVisibility(R.id.picture, width < 230 ? View.GONE : View.VISIBLE); // the title needs the room
            views.setTextViewText(R.id.title, show.optString("title"));
            WidgetViews.text(views, R.id.place, row.place > 0 && queued ? String.valueOf(row.place) : "");
            if (row.type.equals("next")) {
                WidgetViews.text(views, R.id.chip, "");
                WidgetViews.text(views, R.id.line, show.optString("about"));
                views.setViewVisibility(R.id.bar, View.GONE);
                views.setInt(R.id.button, "setBackgroundResource", R.drawable.widget_button_tint);
                views.setTextColor(R.id.button, context.getColor(R.color.widget_accent));
                views.setViewVisibility(R.id.button, View.VISIBLE);
                views.setTextViewText(R.id.button, context.getString(R.string.widget_start));
                views.setContentDescription(R.id.button, context.getString(R.string.widget_start_about, show.optString("title")));
                views.setOnClickFillInIntent(R.id.button, WidgetTap.fill("start", id));
                views.setOnClickFillInIntent(R.id.row, WidgetTap.fill("show", id));
                return views;
            }
            int episodes = show.optInt("episodes");
            int left = WidgetViews.fresh(show, now);
            WidgetViews.text(views, R.id.chip, left > 0 && width >= 250 ? context.getString(R.string.widget_new, left) : "");
            WidgetViews.text(views, R.id.line, row.type.equals("airs") ? airing(show, now) : WidgetViews.standing(context, show, now));
            views.setViewVisibility(R.id.bar, episodes > 0 && !row.type.equals("airs") ? View.VISIBLE : View.GONE);
            views.setProgressBar(R.id.bar, Math.max(1, episodes), Math.min(episodes, show.optInt("progress")), false);
            WidgetViews.button(context, views, show, canEdit, now);
            boolean finished = WidgetState.finished(show);
            views.setInt(R.id.button, "setBackgroundResource", finished ? R.drawable.widget_button_tint : R.drawable.widget_button_main);
            views.setTextColor(R.id.button, context.getColor(finished ? R.color.widget_accent : R.color.widget_on_main));
            views.setOnClickFillInIntent(R.id.button, WidgetTap.fill(WidgetState.finished(show) ? "status" : "count", id));
            views.setOnClickFillInIntent(R.id.row, WidgetTap.fill(canEdit ? "status" : "show", id));
            return views;
        }

        private String airing(JSONObject show, long now) {
            int left = WidgetState.released(show, now) - show.optInt("progress");
            if (left > 0) return context.getString(R.string.widget_out_now, show.optInt("progress") + 1);
            long[] airs = WidgetState.airs(show, now);
            return airs == null ? "" : context.getString(R.string.widget_coming, (int) airs[0], WidgetViews.when(context, airs[1], now));
        }

        /** What to start now, large and in the colours of its cover. */
        private RemoteViews first(JSONObject show) {
            String id = show.optString("id");
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_first);
            WidgetViews.backdrop(context, views, R.id.row, show.optString("img"), width - 20, 128, 18);
            WidgetViews.cover(context, views, show.optString("img"), 76, 108, 11);
            views.setViewVisibility(R.id.cover, width < 260 ? View.GONE : View.VISIBLE);
            views.setTextViewText(R.id.why, context.getString(queued ? R.string.widget_first_next : R.string.widget_first_saved));
            views.setTextViewText(R.id.title, show.optString("title"));
            WidgetViews.text(views, R.id.line, show.optString("about"));
            views.setTextViewText(R.id.button, context.getString(width < 180 ? R.string.widget_start : R.string.widget_start_long));
            views.setContentDescription(R.id.button, context.getString(R.string.widget_start_about, show.optString("title")));
            views.setOnClickFillInIntent(R.id.button, WidgetTap.fill("start", id));
            views.setOnClickFillInIntent(R.id.row, WidgetTap.fill("show", id));
            return views;
        }

        private RemoteViews tier(JSONObject tier) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_tier);
            views.setTextViewText(R.id.title, tier.optString("name"));
            int color;
            try { color = Color.parseColor(tier.optString("color")); } catch (IllegalArgumentException e) { color = Color.LTGRAY; }
            views.setInt(R.id.color, "setColorFilter", color);
            views.setInt(R.id.tint, "setColorFilter", color);
            views.setInt(R.id.tint, "setImageAlpha", 56);
            JSONArray items = tier.optJSONArray("items");
            int shown = items == null ? 0 : Math.min(covers, items.length());
            views.removeAllViews(R.id.covers);
            for (int i = 0; i < shown; i++) {
                JSONObject show = items.optJSONObject(i);
                RemoteViews cover = new RemoteViews(context.getPackageName(), R.layout.widget_cover);
                WidgetViews.cover(context, cover, show.optString("img"), 38, 54, 9);
                cover.setContentDescription(R.id.cover, show.optString("title"));
                cover.setOnClickFillInIntent(R.id.cover, WidgetTap.fill("show", show.optString("id")));
                views.addView(R.id.covers, cover);
            }
            int others = tier.optInt("count") - shown;
            WidgetViews.text(views, R.id.more, others > 0 ? context.getString(R.string.widget_more, others) : "");
            views.setOnClickFillInIntent(R.id.row, WidgetTap.fill("view", "editor"));
            return views;
        }

        @Override
        public RemoteViews getLoadingView() {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_head);
            views.setTextViewText(R.id.title, "");
            return views;
        }

        @Override
        public int getViewTypeCount() {
            return 4;
        }

        @Override
        public long getItemId(int position) {
            List<Row> all = rows;
            if (position >= all.size()) return position;
            Row row = all.get(position);
            return (row.type + row.data.optString("id") + row.data.optString("name")).hashCode();
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
