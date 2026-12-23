package com.myanimetierlist.app.widgets;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the widgets show, and the changes made on them that the page has not taken over yet. Only data: reading and
 * writing the file is WidgetStore's. The page makes `data` (src/lib/widgets.js, snapshotOf).
 */
public final class WidgetState {

    private static final long WEEK = 7L * 24 * 3600 * 1000;

    final JSONObject root;

    WidgetState(JSONObject root) {
        this.root = root;
    }

    JSONObject data() {
        return child(root, "data");
    }

    private static JSONObject child(JSONObject of, String key) {
        JSONObject found = of.optJSONObject(key);
        return found == null ? new JSONObject() : found;
    }

    private static JSONArray items(JSONObject of, String key) {
        JSONArray found = of.optJSONArray(key);
        return found == null ? new JSONArray() : found;
    }

    public JSONArray list(String name) {
        return items(data(), name);
    }

    public JSONArray edits() {
        return items(root, "edits");
    }

    /** The page has given its lists at least once. */
    public boolean ready() {
        return root.has("data");
    }

    public String account() {
        return child(data(), "account").optString("id");
    }

    public boolean onMal() {
        return child(data(), "account").optBoolean("mal");
    }

    public boolean onAni() {
        return child(data(), "account").optBoolean("ani");
    }

    /** Episodes and statuses belong to an account, as in the app. */
    public boolean canEdit() {
        return onMal() || onAni();
    }

    public String problem() {
        return root.optString("problem");
    }

    void problem(String text) throws JSONException {
        root.put("problem", text);
    }

    static int find(JSONArray in, String id) {
        for (int i = 0; i < in.length(); i++) {
            JSONObject item = in.optJSONObject(i);
            if (item != null && item.optString("id").equals(id)) return i;
        }
        return -1;
    }

    public JSONObject watching(String id) {
        return list("watching").optJSONObject(find(list("watching"), id));
    }

    /** How many episodes are out by now. The page says when the next one airs; after that they come weekly. */
    public static int released(JSONObject show, long now) {
        int episodes = show.optInt("episodes");
        JSONObject next = show.optJSONObject("next");
        if (next == null) return episodes > 0 ? episodes : Integer.MAX_VALUE;
        long since = now - next.optLong("at");
        long out = next.optInt("episode") - 1 + (since >= 0 ? 1 + since / WEEK : 0);
        return (int) (episodes > 0 ? Math.min(episodes, out) : out);
    }

    /** { episode, at } of the next one to air after `now`, or null. */
    public static long[] airs(JSONObject show, long now) {
        JSONObject next = show.optJSONObject("next");
        if (next == null) return null;
        long at = next.optLong("at");
        long weeks = now >= at ? 1 + (now - at) / WEEK : 0;
        long episode = next.optInt("episode") + weeks;
        int episodes = show.optInt("episodes");
        return episodes > 0 && episode > episodes ? null : new long[] { episode, at + weeks * WEEK };
    }

    public static boolean finished(JSONObject show) {
        return show.optInt("episodes") > 0 && show.optInt("progress") >= show.optInt("episodes");
    }

    public static boolean canCount(JSONObject show, long now) {
        return !finished(show) && show.optInt("progress") < released(show, now);
    }

    // ---- changes ----

    /** Counts `by` episodes. False when there is nothing to count. */
    boolean count(String id, int by, long now) throws JSONException {
        JSONObject show = watching(id);
        if (show == null || !canEdit()) return false;
        if (by > 0 && !canCount(show, now)) return false;
        int to = show.optInt("progress") + by;
        if (to < 0) return false;
        add(new JSONObject().put("id", id).put("progress", to), now);
        return true;
    }

    boolean status(String id, String status, long now) throws JSONException {
        JSONObject show = watching(id);
        if (show == null || !canEdit()) return false;
        JSONObject edit = new JSONObject().put("id", id).put("status", status);
        if ("completed".equals(status) && show.optInt("episodes") > 0) edit.put("progress", show.optInt("episodes"));
        add(edit, now);
        return true;
    }

    /** Starts a show from Up next. */
    boolean start(String id, long now) throws JSONException {
        JSONObject show = list("upnext").optJSONObject(find(list("upnext"), id));
        if (show == null) return false;
        add(new JSONObject().put("id", id).put("status", "watching").put("start", true).put("show", card(show)), now);
        return true;
    }

    /** Saves a suggestion to Plan to Watch. */
    boolean later(String id, long now) throws JSONException {
        JSONObject show = list("discover").optJSONObject(find(list("discover"), id));
        if (show == null) return false;
        add(new JSONObject().put("id", id).put("status", "plan_to_watch").put("later", true).put("show", card(show)), now);
        return true;
    }

    private static JSONObject card(JSONObject show) throws JSONException {
        JSONObject card = new JSONObject().put("title", show.optString("title"));
        return show.has("img") ? card.put("img", show.optString("img")) : card;
    }

    private void add(JSONObject edit, long now) throws JSONException {
        apply(edit);
        long n = root.optLong("n") + 1;
        root.put("n", n);
        // Only the last word on a show is sent, so a change not sent yet takes the new one in.
        JSONArray edits = new JSONArray();
        for (int i = 0; i < edits().length(); i++) {
            JSONObject old = edits().getJSONObject(i);
            if (old.optString("id").equals(edit.optString("id")) && !old.optBoolean("sent")) {
                for (String key : new String[] { "status", "progress", "start", "later", "show" }) if (old.has(key) && !edit.has(key)) edit.put(key, old.get(key));
            } else edits.put(old);
        }
        root.put("edits", edits.put(edit.put("n", n).put("at", now)));
    }

    /** Shows a change on the widgets at once. */
    private void apply(JSONObject edit) throws JSONException {
        String id = edit.optString("id");
        if (edit.optBoolean("start") && watching(id) == null) {
            JSONObject show = edit.optJSONObject("show");
            int at = find(list("upnext"), id);
            if (at >= 0) list("upnext").remove(at);
            if (show != null) list("watching").put(new JSONObject(show.toString()).put("id", id).put("progress", 0));
        }
        if (edit.optBoolean("later")) {
            int at = find(list("discover"), id);
            if (at >= 0) list("discover").remove(at);
        }
        JSONObject show = watching(id);
        if (show == null) return;
        if (edit.has("progress")) show.put("progress", edit.getInt("progress"));
        if (edit.has("status") && !"watching".equals(edit.optString("status"))) list("watching").remove(find(list("watching"), id));
    }

    // ---- with the page and the lists ----

    /** New lists from the page. Changes it has not taken yet stay visible; those of another account are dropped. */
    void set(JSONObject data) throws JSONException {
        String was = account();
        boolean first = !ready();
        root.put("data", data);
        if (!first && !was.equals(account())) root.put("edits", new JSONArray());
        root.put("problem", "");
        reapply(true);
    }

    private void reapply(boolean sent) throws JSONException {
        for (int i = 0; i < edits().length(); i++) if (sent || !edits().getJSONObject(i).optBoolean("sent")) apply(edits().getJSONObject(i));
    }

    /** The page has taken every change up to `n`. */
    void done(long n) throws JSONException {
        JSONArray left = new JSONArray();
        for (int i = 0; i < edits().length(); i++) if (edits().getJSONObject(i).optLong("n") > n) left.put(edits().getJSONObject(i));
        root.put("edits", left);
    }

    /** The first change not on the lists yet, or null. */
    JSONObject unsent() {
        for (int i = 0; i < edits().length(); i++) {
            JSONObject edit = edits().optJSONObject(i);
            if (edit != null && !edit.optBoolean("sent") && !edit.optBoolean("app")) return edit;
        }
        return null;
    }

    /** Marks change `n`: "sent", or "app" when only the page can bring it to the lists. */
    void mark(long n, String as) throws JSONException {
        for (int i = 0; i < edits().length(); i++) if (edits().getJSONObject(i).optLong("n") == n) edits().getJSONObject(i).put(as, true);
    }

    /** The shows being watched as MyAnimeList has them now, for changes made somewhere else. */
    void refresh(JSONArray shows) throws JSONException {
        JSONArray old = list("watching");
        JSONArray next = new JSONArray();
        for (int i = 0; i < old.length(); i++) { // the order stays
            JSONObject had = old.getJSONObject(i);
            JSONObject now = shows.optJSONObject(find(shows, had.optString("id")));
            if (now == null) continue;
            had.put("progress", now.optInt("progress"));
            if (now.optInt("episodes") > 0) had.put("episodes", now.optInt("episodes"));
            next.put(had);
        }
        for (int i = 0; i < shows.length(); i++) {
            JSONObject show = shows.getJSONObject(i);
            if (find(old, show.optString("id")) >= 0) continue;
            next.put(new JSONObject().put("id", show.optString("id")).put("title", show.optString("title")).put("img", show.optString("img"))
                .put("progress", show.optInt("progress")).put("episodes", show.optInt("episodes")));
        }
        data().put("watching", next);
        reapply(false); // what was sent is in what came back
    }

    // ---- which one is shown on the widgets that show one at a time ----

    int turn(String kind, int of) {
        return of == 0 ? 0 : Math.floorMod(child(root, "turn").optInt(kind), of);
    }

    void turn(String kind, int by, int of) throws JSONException {
        JSONObject turns = child(root, "turn");
        root.put("turn", turns.put(kind, of == 0 ? 0 : Math.floorMod(turn(kind, of) + by, of)));
    }
}
