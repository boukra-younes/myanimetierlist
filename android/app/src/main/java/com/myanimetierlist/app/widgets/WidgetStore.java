package com.myanimetierlist.app.widgets;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** Keeps the widgets' state in one private file of the app. */
public final class WidgetStore {

    interface Change<T> {
        T on(WidgetState state) throws JSONException;
    }

    private WidgetStore() {}

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getFilesDir(), "widgets.json"));
    }

    public static synchronized WidgetState read(Context context) {
        try {
            return new WidgetState(new JSONObject(new String(file(context).readFully(), StandardCharsets.UTF_8)));
        } catch (IOException | JSONException e) {
            return new WidgetState(new JSONObject()); // nothing yet
        }
    }

    /** Reads, changes and writes as one step. Null when the change could not be made. */
    static synchronized <T> T change(Context context, Change<T> change) {
        AtomicFile file = file(context);
        FileOutputStream out = null;
        try {
            WidgetState state = read(context);
            T result = change.on(state);
            out = file.startWrite();
            out.write(state.root.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
            return result;
        } catch (IOException | JSONException e) {
            if (out != null) file.failWrite(out);
            return null;
        }
    }
}
