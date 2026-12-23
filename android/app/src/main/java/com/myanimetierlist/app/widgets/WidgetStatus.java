package com.myanimetierlist.app.widgets;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.TextView;
import com.myanimetierlist.app.R;
import org.json.JSONObject;

/** A small window over the home screen: the episode and the status of one show, without opening the app. */
public class WidgetStatus extends Activity {

    private static final int[] ROWS = { R.id.st_watching, R.id.st_completed, R.id.st_on_hold, R.id.st_dropped, R.id.st_plan_to_watch };
    private static final String[] STATUSES = { "watching", "completed", "on_hold", "dropped", "plan_to_watch" };

    private String id;

    static Intent of(Context context, String id) {
        return new Intent(context, WidgetStatus.class).setData(Uri.parse("widget:status/" + id)).putExtra("id", id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        id = getIntent().getStringExtra("id");
        setContentView(R.layout.widget_status);
        findViewById(R.id.less).setOnClickListener((v) -> { WidgetTap.act(this, "uncount", id, ""); show(); });
        findViewById(R.id.more).setOnClickListener((v) -> { WidgetTap.act(this, "count", id, ""); show(); });
        findViewById(R.id.open).setOnClickListener((v) -> { startActivity(WidgetTap.link(this, "show", id)); finish(); });
        for (int i = 0; i < ROWS.length; i++) {
            TextView row = findViewById(ROWS[i]);
            String status = STATUSES[i];
            row.setOnClickListener((v) -> {
                if (!status.equals("watching") && WidgetTap.act(this, "to:" + status, id, "")) WidgetTap.say(this, getString(R.string.widget_moved, row.getText()));
                finish();
            });
        }
        show();
    }

    private void show() {
        WidgetState state = WidgetStore.read(this);
        JSONObject show = state.watching(id);
        if (show == null) { finish(); return; } // moved meanwhile
        long now = System.currentTimeMillis();
        this.<TextView>findViewById(R.id.title).setText(show.optString("title"));
        this.<TextView>findViewById(R.id.line).setText(WidgetViews.episodes(this, show));
        enable(R.id.less, show.optInt("progress") > 0);
        enable(R.id.more, WidgetState.canCount(show, now));
        TextView current = findViewById(R.id.st_watching);
        current.setBackgroundResource(R.drawable.widget_button);
        current.setCompoundDrawablesRelativeWithIntrinsicBounds(0, 0, R.drawable.widget_ic_check, 0);
        current.setSelected(true);
    }

    private void enable(int id, boolean on) {
        View view = findViewById(id);
        view.setEnabled(on);
        view.setAlpha(on ? 1 : .35f);
    }
}
