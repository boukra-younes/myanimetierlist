package com.myanimetierlist.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import com.myanimetierlist.app.R;

/** The home-screen widgets. Each kind is a class of its own because Android tells them apart that way. */
public abstract class Widgets extends AppWidgetProvider {

    public static class Watching extends Widgets {}

    public static class One extends Widgets {}

    public static class Next extends Widgets {}

    public static class Both extends Widgets {}

    public static class Episodes extends Widgets {}

    public static class Tiers extends Widgets {}

    public static class Discover extends Widgets {}

    public static class Stats extends Widgets {}

    /** `view`: the page of the app its title opens. */
    enum Kind {
        WATCHING(Watching.class, R.string.widget_watching, true, "library", R.drawable.widget_ic_watching),
        ONE(One.class, R.string.widget_one, false, "library", 0),
        NEXT(Next.class, R.string.widget_next, true, "library", R.drawable.widget_ic_queue),
        BOTH(Both.class, R.string.widget_both, true, "library", R.drawable.widget_ic_watching),
        EPISODES(Episodes.class, R.string.widget_episodes, true, "seasonal", R.drawable.widget_ic_episodes),
        TIERS(Tiers.class, R.string.widget_tiers, true, "editor", R.drawable.widget_ic_tiers),
        DISCOVER(Discover.class, R.string.widget_discover, false, "discover", 0),
        STATS(Stats.class, R.string.widget_stats, false, "stats", 0);

        final Class<? extends Widgets> provider;
        final int title;
        final boolean list;
        final String view;
        final int icon;

        Kind(Class<? extends Widgets> provider, int title, boolean list, String view, int icon) {
            this.provider = provider;
            this.title = title;
            this.list = list;
            this.view = view;
            this.icon = icon;
        }

        static Kind of(String name) {
            for (Kind kind : values()) if (kind.name().equalsIgnoreCase(name)) return kind;
            return null;
        }

        ComponentName name(Context context) {
            return new ComponentName(context, provider);
        }
    }

    private Kind kind() {
        for (Kind kind : Kind.values()) if (kind.provider == getClass()) return kind;
        throw new IllegalStateException();
    }

    static boolean placed(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (Kind kind : Kind.values()) if (manager.getAppWidgetIds(kind.name(context)).length > 0) return true;
        return false;
    }

    static void drawAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        WidgetState state = WidgetStore.read(context);
        for (Kind kind : Kind.values()) draw(context, manager, kind, state, manager.getAppWidgetIds(kind.name(context)));
    }

    @SuppressWarnings("deprecation") // the newer way needs Android 12, and holds every row in memory at once
    private static void draw(Context context, AppWidgetManager manager, Kind kind, WidgetState state, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, WidgetViews.of(context, kind, id, manager.getAppWidgetOptions(id), state));
        if (kind.list && ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, R.id.list);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        draw(context, manager, kind(), WidgetStore.read(context), ids);
        WidgetSync.regularly(context, true);
        WidgetSync.soon(context, true);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        draw(context, manager, kind(), WidgetStore.read(context), new int[] { id });
    }

    @Override
    public void onDisabled(Context context) {
        if (!placed(context)) WidgetSync.regularly(context, false);
    }
}
