package com.myanimetierlist.app.widgets;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36, manifest = Config.NONE, application = android.app.Application.class)
public class WidgetStateTest {

    static final long NOW = 1_800_000_000_000L;
    static final long DAY = 24L * 3600 * 1000;

    static JSONObject lists(String account) throws Exception {
        return new JSONObject("{account:{id:'" + account + "',mal:true,ani:true},watching:[{id:'1',title:'One',progress:4,episodes:12,next:{episode:6,at:" + (NOW + DAY)
            + "}},{id:'2',title:'Two',progress:11,episodes:12}],queued:true,upnext:[{id:'3',title:'Three',img:'https://cdn.myanimelist.net/3.jpg'}],discover:[{id:'4',title:'Four'},{id:'5',title:'Five'}]}");
    }

    static WidgetState state() throws Exception {
        WidgetState state = new WidgetState(new JSONObject());
        state.set(lists("a"), NOW);
        return state;
    }

    @Test
    public void countsOnlyEpisodesThatAreOut() throws Exception {
        WidgetState s = state();
        assertTrue(s.count("1", 1, NOW));
        assertEquals(5, s.watching("1").getInt("progress"));
        assertFalse("episode 6 airs tomorrow", s.count("1", 1, NOW));
        assertTrue("and then it is out", s.count("1", 1, NOW + 2 * DAY));
        assertFalse(s.count("1", 1, NOW + 2 * DAY));
        assertTrue(s.count("2", 1, NOW));
        assertFalse("12 of 12", s.count("2", 1, NOW));
        assertTrue(WidgetState.finished(s.watching("2")));
        assertFalse(s.count("9", 1, NOW));
    }

    @Test
    public void knowsWhatAirsAfterTheOneItWasTold() throws Exception {
        JSONObject show = state().watching("1");
        assertArrayEquals(new long[] { 6, NOW + DAY }, WidgetState.airs(show, NOW));
        assertArrayEquals(new long[] { 8, NOW + 15 * DAY }, WidgetState.airs(show, NOW + 9 * DAY));
        assertEquals(7, WidgetState.released(show, NOW + 9 * DAY));
        assertNull("the season is over", WidgetState.airs(show, NOW + 100 * DAY));
        assertEquals(12, WidgetState.released(show, NOW + 100 * DAY));
    }

    @Test
    public void severalTapsAreOneChange() throws Exception {
        WidgetState s = state();
        s.start("3", NOW);
        s.count("3", 1, NOW);
        s.count("3", 1, NOW);
        assertEquals(1, s.edits().length());
        JSONObject edit = s.unsent();
        assertEquals("watching", edit.getString("status"));
        assertEquals(2, edit.getInt("progress"));
        assertTrue(edit.getBoolean("start"));
        assertEquals("Three", edit.getJSONObject("show").getString("title"));
        assertEquals(0, s.list("upnext").length());
        // One that is on its way already is not changed: the next tap is a change of its own.
        s.mark(edit.getLong("n"), "sent");
        s.count("3", 1, NOW);
        assertEquals(2, s.edits().length());
        assertEquals(3, s.unsent().getInt("progress"));
    }

    @Test
    public void aStatusTakesAShowOffTheList() throws Exception {
        WidgetState s = state();
        assertTrue(s.status("2", "completed", NOW));
        assertNull(s.watching("2"));
        assertEquals(12, s.unsent().getInt("progress"));
        assertTrue(s.later("4", NOW));
        assertEquals(1, s.list("discover").length());
    }

    @Test
    public void staysAsChangedUntilThePageHasIt() throws Exception {
        WidgetState s = state();
        s.count("1", 1, NOW);
        s.mark(1, "sent");
        s.set(lists("a"), NOW); // a copy from before the change
        assertEquals(5, s.watching("1").getInt("progress"));
        s.done(1);
        assertEquals(0, s.edits().length());
        s.count("1", 1, NOW + 2 * DAY);
        s.set(lists("b"), NOW); // someone else logged in
        assertEquals(0, s.edits().length());
        assertEquals(4, s.watching("1").getInt("progress"));
    }

    /** The server's answer: `data` over the account of state(). */
    private static JSONObject answer(String data, boolean watching, boolean airing) throws Exception {
        return new JSONObject("{data:{account:{id:'a'}," + data + "}}").put("watching", watching).put("airing", airing);
    }

    private static String ids(WidgetState s, String list) {
        StringBuilder ids = new StringBuilder();
        for (int i = 0; i < s.list(list).length(); i++) ids.append(s.list(list).optJSONObject(i).optString("id")).append(' ');
        return ids.toString().trim();
    }

    @Test
    public void takesOverWhatWasChangedSomewhereElse() throws Exception {
        WidgetState s = state();
        s.count("1", 1, NOW);
        s.mark(1, "sent");
        s.server(answer("rev:3,queued:true,watching:[{id:'7',title:'Seven',progress:1},{id:'1',progress:7,episodes:12}],upnext:[{id:'5',title:'Five'},{id:'3',title:'Three'}],tiers:{title:'T'}", true, false), NOW);
        assertEquals("sent before, and counted on somewhere else since", 7, s.watching("1").getInt("progress"));
        assertNull(s.watching("2"));
        assertEquals("Seven", s.list("watching").getJSONObject(1).getString("title"));
        assertEquals("what airs next is kept", 6, s.watching("1").getJSONObject("next").getInt("episode"));
        assertEquals("the queue in its new order", "5 3", ids(s, "upnext"));
        assertEquals("saved meanwhile, so not suggested", "4", ids(s, "discover"));
        assertEquals("T", s.data().getJSONObject("tiers").getString("title"));
        assertEquals(NOW, s.readAt());
        s.server(answer("rev:3,watching:[{id:'1',progress:7,episodes:12}],upnext:[]", true, true), NOW);
        assertNull("it has ended", s.watching("1").optJSONObject("next"));
        assertEquals("", ids(s, "upnext"));
    }

    @Test
    public void whatWasStartedHereIsNotUpNextAgain() throws Exception {
        WidgetState s = state();
        s.start("3", NOW);
        s.mark(1, "sent");
        s.server(answer("rev:1,watching:[{id:'3',title:'Three',progress:0}],upnext:[{id:'3',title:'Three'},{id:'8',title:'Eight'}]", true, true), NOW);
        assertEquals("3", ids(s, "watching"));
        assertEquals("8", ids(s, "upnext"));
        s.status("3", "completed", NOW);
        s.mark(2, "sent");
        s.server(answer("rev:1,watching:[],upnext:[{id:'3',title:'Three'},{id:'8',title:'Eight'}]", true, true), NOW);
        assertEquals("", ids(s, "watching"));
        assertEquals("8", ids(s, "upnext"));
    }

    @Test
    public void theNewerCopyOfTheAccountWins() throws Exception {
        WidgetState s = new WidgetState(new JSONObject());
        s.set(lists("a").put("rev", 5).put("unsaved", true), NOW);
        s.server(answer("rev:5,watching:[],upnext:[{id:'8',title:'Eight'}]", true, true), NOW);
        assertEquals("the app could not save its queue yet", "3", ids(s, "upnext"));
        assertEquals("", ids(s, "watching"));
        s.server(answer("rev:6,watching:[],upnext:[{id:'8',title:'Eight'}]", true, true), NOW);
        assertEquals("8", ids(s, "upnext"));
        s.set(lists("a").put("rev", 5), NOW); // a page that was left open
        assertEquals("8", ids(s, "upnext"));
        s.set(lists("a").put("rev", 7), NOW);
        assertEquals("3", ids(s, "upnext"));
        s.server(new JSONObject("{data:{account:{id:'b'},rev:9,upnext:[]},watching:true}"), NOW);
        assertEquals("someone else's", "3", ids(s, "upnext"));
    }

    @Test
    public void keepsWhatItHasWhileMyAnimeListDoesNotAnswer() throws Exception {
        WidgetState s = state();
        s.refreshing(true, NOW);
        assertTrue(s.refreshing(NOW + 5000));
        s.server(answer("rev:1,watching:[],upnext:[{id:'8',title:'Eight'}]", false, false), NOW);
        assertEquals("1 2", ids(s, "watching"));
        assertEquals("8", ids(s, "upnext"));
        assertFalse(s.refreshing(NOW + 5000));
    }

    @Test
    public void aGuestCanSaveButNotCount() throws Exception {
        WidgetState s = new WidgetState(new JSONObject());
        s.set(lists("").put("account", new JSONObject("{id:'',mal:false,ani:false}")), NOW);
        assertFalse(s.count("1", 1, NOW));
        assertFalse(s.status("1", "dropped", NOW));
        assertTrue(s.later("4", NOW));
        assertTrue(s.start("3", NOW));
    }

    @Test
    public void goesRound() throws Exception {
        WidgetState s = state();
        assertEquals(0, s.turn("discover", 2));
        s.turn("discover", 1, 2);
        assertEquals(1, s.turn("discover", 2));
        assertEquals("one was saved", 0, s.turn("discover", 1));
        s.turn("discover", 1, 2);
        assertEquals(0, s.turn("discover", 2));
        assertEquals(0, s.turn("discover", 0));
    }
}
