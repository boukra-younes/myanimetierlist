package com.myanimetierlist.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import org.json.JSONObject;

/** The page's side of the widgets (src/lib/widgets.js): it gives them its lists and takes over what was changed on them. */
@CapacitorPlugin(name = "Widgets")
public class WidgetsPlugin extends Plugin {

    private static WeakReference<WidgetsPlugin> open = new WeakReference<>(null);

    @Override
    public void load() {
        open = new WeakReference<>(this);
    }

    /** Tells the page, when there is one, that something was changed on a widget. */
    static void edited() {
        WidgetsPlugin plugin = open.get();
        if (plugin != null) plugin.notifyListeners("edited", new JSObject());
    }

    @PluginMethod
    public void set(PluginCall call) {
        JSObject given = call.getObject("data");
        if (given == null) { call.reject("no data"); return; }
        Context context = getContext();
        Boolean done = WidgetStore.change(context, (state) -> { state.set(new JSONObject(given.toString()), System.currentTimeMillis()); return true; });
        if (done == null) { call.reject("not saved"); return; }
        Widgets.drawAll(context);
        if (Widgets.placed(context)) WidgetSync.soon(context, false); // for the covers
        call.resolve();
    }

    @PluginMethod
    public void take(PluginCall call) {
        WidgetState state = WidgetStore.read(getContext());
        call.resolve(new JSObject().put("edits", state.edits()).put("upTo", state.root.optLong("n")));
    }

    @PluginMethod
    public void done(PluginCall call) {
        long upTo = call.getData().optLong("upTo");
        WidgetStore.change(getContext(), (state) -> { state.done(upTo); return true; });
        call.resolve();
    }

    /** Asks the home screen to add a widget; the person confirms it there. */
    @PluginMethod
    public void pin(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        Widgets.Kind kind = Widgets.Kind.of(call.getString("kind"));
        boolean ok = kind != null && manager.isRequestPinAppWidgetSupported() && manager.requestPinAppWidget(kind.name(getContext()), null, null);
        call.resolve(new JSObject().put("ok", ok));
    }
}
