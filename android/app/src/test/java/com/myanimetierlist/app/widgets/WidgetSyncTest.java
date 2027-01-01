package com.myanimetierlist.app.widgets;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36)
public class WidgetSyncTest {

    private Context context;
    private final List<String> asked = new ArrayList<>();
    private int code = 200;
    private String answer = "{status:'watching',ani:'ok'}";
    private Runnable during = () -> {};

    private final class Fake extends WidgetApi {

        Fake() { super(context); }

        @Override
        Answer get(String path) throws IOException { return answer(path); }

        @Override
        Answer post(String path, JSONObject body) throws IOException { return answer(path + " " + body); }

        private Answer answer(String what) throws IOException {
            asked.add(what);
            during.run();
            if (code == 0) throw new IOException("no connection");
            try { return new Answer(code, new JSONObject(answer)); } catch (org.json.JSONException e) { throw new IOException(e); }
        }
    }

    private boolean tap(String what, String id) {
        return Boolean.TRUE.equals(WidgetStore.change(context, (s) -> what.equals("count") ? s.count(id, 1, WidgetStateTest.NOW) : s.later(id, WidgetStateTest.NOW)));
    }

    private JSONObject edit(int i) {
        return WidgetStore.read(context).edits().optJSONObject(i);
    }

    @Before
    public void lists() {
        context = RuntimeEnvironment.getApplication();
        WidgetStore.change(context, (s) -> { try { s.set(WidgetStateTest.lists("a"), WidgetStateTest.NOW); } catch (Exception e) { throw new IllegalStateException(e); } return true; });
    }

    @Test
    public void sendsEachChangeOnce() {
        tap("count", "1");
        tap("later", "4");
        assertTrue(WidgetSync.run(context, new Fake(), false));
        assertEquals("/api/mallist {\"id\":\"1\",\"progress\":5,\"ani\":true,\"episodes\":12}", asked.get(0));
        assertEquals("/api/mallist {\"id\":\"4\",\"status\":\"plan_to_watch\",\"onlyIfMissing\":true,\"ani\":true}", asked.get(1));
        assertTrue(edit(0).optBoolean("sent") && edit(1).optBoolean("sent"));
        assertTrue(WidgetSync.run(context, new Fake(), false));
        assertEquals(2, asked.size());
    }

    @Test
    public void keepsTheChangeWithoutAConnection() {
        tap("count", "1");
        code = 0;
        assertFalse(WidgetSync.run(context, new Fake(), false));
        code = 502;
        assertFalse(WidgetSync.run(context, new Fake(), false));
        assertFalse(edit(0).optBoolean("sent"));
        code = 200;
        assertTrue(WidgetSync.run(context, new Fake(), false));
        assertTrue(edit(0).optBoolean("sent"));
    }

    @Test
    public void aTapWhileSendingIsSentToo() {
        tap("count", "2");
        during = () -> { during = () -> {}; WidgetStore.change(context, (s) -> s.count("2", -1, WidgetStateTest.NOW)); };
        assertTrue(WidgetSync.run(context, new Fake(), false));
        assertEquals(2, asked.size());
        assertTrue(asked.get(1).contains("\"progress\":11"));
    }

    @Test
    public void leavesItToTheAppWhenLoggedOut() {
        tap("count", "1");
        code = 401;
        assertTrue(WidgetSync.run(context, new Fake(), true));
        assertEquals(1, asked.size());
        assertFalse(WidgetStore.read(context).problem().isEmpty());
        assertTrue(edit(0).optBoolean("app"));
        assertFalse(edit(0).optBoolean("sent"));
    }

    @Test
    public void leavesRefusedChangesToTheApp() {
        tap("count", "1");
        code = 400;
        assertTrue(WidgetSync.run(context, new Fake(), false));
        assertTrue(edit(0).optBoolean("app"));
    }

    @Test
    public void readsTheAccountAndWhatIsWatchedNow() {
        answer = "{data:{account:{id:'a'},rev:2,watching:[{id:'1',title:'One',progress:5,episodes:12}],upnext:[{id:'8',title:'Eight'}]},watching:true,airing:true}";
        assertTrue(WidgetSync.run(context, new Fake(), true));
        assertEquals("/api/mal?widgets=1", asked.get(0));
        assertEquals(5, WidgetStore.read(context).watching("1").optInt("progress"));
        assertNull(WidgetStore.read(context).watching("2"));
        assertEquals("Eight", WidgetStore.read(context).list("upnext").optJSONObject(0).optString("title"));
        answer = "{}";
        assertFalse("nothing useful came back", WidgetSync.run(context, new Fake(), true));
        assertEquals(1, WidgetStore.read(context).list("upnext").length());
    }
}
