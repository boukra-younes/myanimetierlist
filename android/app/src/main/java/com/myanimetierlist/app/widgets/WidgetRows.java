package com.myanimetierlist.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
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

        final String type; // "head", "watching", "next", "airs" or "tier"
        final JSONObject data;

        Row(String type, JSONObject data) {
            this.type = type;
            this.data = data;
        }
    }

    static List<Row> rows(Context context, Widgets.Kind kind, WidgetState state, long now) {
        List<Row> rows = new ArrayList<>();
        switch (kind) {
            case WATCHING: all(rows, "watching", state.list("watching")); break;
            case NEXT: all(rows, "next", state.list("upnext")); break;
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
        for (int i = 0; i < shows.length(); i++) rows.add(new Row(type, shows.optJSONObject(i)));
    }

    private static Row head(String title) {
        try {
            return new Row("head", new JSONObject().put("title", title));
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
        for (JSONObject show : out) rows.add(new Row("airs", show));
        for (JSONObject show : coming) rows.add(new Row("airs", show));
    }

    static final class Rows implements RemoteViewsFactory {

        private final Context context;
        private final Widgets.Kind kind;
        private final int widget;
        private volatile List<Row> rows = new ArrayList<>();
        private volatile boolean canEdit;
        private volatile int covers = 5;

        Rows(Context context, Widgets.Kind kind, int widget) {
            this.context = context;
            this.kind = kind;
            this.widget = widget;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            WidgetState state = WidgetStore.read(context);
            canEdit = state.canEdit();
            int width = AppWidgetManager.getInstance(context).getAppWidgetOptions(widget).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300);
            covers = Math.max(1, (width - 24 - 44 - 32) / 43); // the edges, the tier's name, the number of others
            rows = kind == null ? new ArrayList<>() : rows(context, kind, state, System.currentTimeMillis());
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
            WidgetViews.cover(context, views, show.optString("img"), 38, 54, 6);
            views.setTextViewText(R.id.title, show.optString("title"));
            if (row.type.equals("next")) {
                views.setViewVisibility(R.id.line, View.GONE);
                views.setViewVisibility(R.id.bar, View.GONE);
                views.setViewVisibility(R.id.button, View.VISIBLE);
                views.setTextViewText(R.id.button, context.getString(R.string.widget_start));
                views.setContentDescription(R.id.button, context.getString(R.string.widget_start_about, show.optString("title")));
                views.setOnClickFillInIntent(R.id.button, WidgetTap.fill("start", id));
                views.setOnClickFillInIntent(R.id.row, WidgetTap.fill("show", id));
                return views;
            }
            int episodes = show.optInt("episodes");
            views.setViewVisibility(R.id.line, View.VISIBLE);
            views.setTextViewText(R.id.line, row.type.equals("airs") ? airing(show, now) : WidgetViews.standing(context, show, now));
            views.setViewVisibility(R.id.bar, episodes > 0 && !row.type.equals("airs") ? View.VISIBLE : View.GONE);
            views.setProgressBar(R.id.bar, Math.max(1, episodes), Math.min(episodes, show.optInt("progress")), false);
            WidgetViews.button(context, views, show, canEdit, now);
            views.setOnClickFillInIntent(R.id.button, WidgetTap.fill(WidgetState.finished(show) ? "status" : "count", id));
            views.setOnClickFillInIntent(R.id.row, WidgetTap.fill(canEdit ? "status" : "show", id));
            return views;
        }

        private String airing(JSONObject show, long now) {
            int left = WidgetState.released(show, now) - show.optInt("progress");
            if (left == 1) return context.getString(R.string.widget_out_now, show.optInt("progress") + 1);
            if (left > 1) return context.getString(R.string.widget_out_many, left);
            long[] airs = WidgetState.airs(show, now);
            return airs == null ? "" : context.getString(R.string.widget_coming, (int) airs[0], WidgetViews.when(context, airs[1], now));
        }

        private RemoteViews tier(JSONObject tier) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_tier);
            views.setTextViewText(R.id.title, tier.optString("name"));
            int color;
            try { color = Color.parseColor(tier.optString("color")); } catch (IllegalArgumentException e) { color = Color.LTGRAY; }
            views.setInt(R.id.color, "setColorFilter", color);
            JSONArray items = tier.optJSONArray("items");
            int shown = items == null ? 0 : Math.min(covers, items.length());
            views.removeAllViews(R.id.covers);
            for (int i = 0; i < shown; i++) {
                JSONObject show = items.optJSONObject(i);
                RemoteViews cover = new RemoteViews(context.getPackageName(), R.layout.widget_cover);
                WidgetViews.cover(context, cover, show.optString("img"), 38, 54, 6);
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
            return 3;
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
