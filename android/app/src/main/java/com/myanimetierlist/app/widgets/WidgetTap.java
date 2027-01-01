package com.myanimetierlist.app.widgets;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;
import com.myanimetierlist.app.MainActivity;
import com.myanimetierlist.app.R;

/**
 * What a tap on a widget does. The rows of a list can only have one kind of tap between them, and one of those opens
 * the app, so a tap on a row always comes to this screen: it shows nothing, does what was asked, and is gone.
 */
public class WidgetTap extends Activity {

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Intent intent = getIntent();
        String what = intent.getStringExtra("do");
        String id = intent.getStringExtra("id");
        if ("show".equals(what) || "view".equals(what)) startActivity(link(this, what, id));
        else if ("status".equals(what)) startActivity(WidgetStatus.of(this, id));
        else act(this, what, id, "");
        finish();
        overridePendingTransition(0, 0);
    }

    /** The same for buttons outside a list, without a screen. */
    public static class Receiver extends BroadcastReceiver {

        @Override
        public void onReceive(Context context, Intent intent) {
            act(context, intent.getStringExtra("do"), intent.getStringExtra("id"), intent.getStringExtra("kind"));
        }
    }

    static boolean act(Context context, String what, String id, String kind) {
        if (what == null) return false;
        if (what.equals("refresh")) {
            if (!online(context)) { say(context, context.getString(R.string.widget_offline)); return false; }
            WidgetStore.change(context, (state) -> { state.refreshing(true, System.currentTimeMillis()); return true; });
            Widgets.drawAll(context); // the button turns until the lists are here
            WidgetSync.soon(context, true);
            return true;
        }
        if (what.equals("turn")) {
            WidgetStore.change(context, (state) -> { state.turn(kind, 1, state.list(kind.equals("one") ? "watching" : "discover").length()); return true; });
            Widgets.drawAll(context);
            return true;
        }
        long now = System.currentTimeMillis();
        Boolean done = WidgetStore.change(context, (state) -> {
            switch (what) {
                case "count": return state.count(id, 1, now);
                case "uncount": return state.count(id, -1, now);
                case "start": return state.start(id, now);
                case "later": return state.later(id, now);
                default: return what.startsWith("to:") && state.status(id, what.substring(3), now);
            }
        });
        Widgets.drawAll(context);
        if (!Boolean.TRUE.equals(done)) return false;
        WidgetSync.soon(context, false);
        WidgetsPlugin.edited();
        if (what.equals("start")) say(context, context.getString(R.string.widget_started));
        if (what.equals("later")) say(context, context.getString(R.string.widget_saved));
        return true;
    }

    private static boolean online(Context context) {
        ConnectivityManager network = context.getSystemService(ConnectivityManager.class);
        return network == null || network.getActiveNetwork() != null;
    }

    static void say(Context context, String text) {
        Toast.makeText(context.getApplicationContext(), text, Toast.LENGTH_SHORT).show();
    }

    // ---- taps ----

    static Intent fill(String what, String id) {
        return new Intent().putExtra("do", what).putExtra("id", id);
    }

    /** For the rows of a list, which fill in what to do. Only this app's own screen can receive it. */
    static PendingIntent rows(Context context) {
        Intent intent = new Intent(context, WidgetTap.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
        return WidgetViews.activity(context, intent, android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
    }

    static PendingIntent quiet(Context context, String what, String id, String kind) {
        Intent intent = new Intent(context, Receiver.class).setData(Uri.parse("widget:" + what + "/" + id + "/" + kind))
            .addFlags(Intent.FLAG_RECEIVER_FOREGROUND).putExtra("do", what).putExtra("id", id).putExtra("kind", kind);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent status(Context context, String id) {
        return WidgetViews.activity(context, WidgetStatus.of(context, id), PendingIntent.FLAG_IMMUTABLE);
    }

    /** Opens the app at a show or a page: src/lib/widgets.js, widgetLink. */
    static PendingIntent app(Context context, String what, String id) {
        Intent intent = new Intent(context, WidgetTap.class).setData(Uri.parse("widget:" + what + "/" + id)).putExtra("do", what).putExtra("id", id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
        return WidgetViews.activity(context, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    static Intent link(Context context, String what, String id) {
        // The app tells links apart by their address, and the same show may be opened twice.
        Uri uri = new Uri.Builder().scheme(context.getString(R.string.custom_url_scheme)).authority("open").appendQueryParameter(what, id)
            .appendQueryParameter("t", String.valueOf(System.currentTimeMillis())).build();
        return new Intent(Intent.ACTION_VIEW, uri, context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }
}
