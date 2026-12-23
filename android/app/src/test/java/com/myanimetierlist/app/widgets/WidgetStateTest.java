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
        state.set(lists("a"));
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
        s.set(lists("a")); // a copy from before the change
        assertEquals(5, s.watching("1").getInt("progress"));
        s.done(1);
        assertEquals(0, s.edits().length());
        s.count("1", 1, NOW + 2 * DAY);
        s.set(lists("b")); // someone else logged in
        assertEquals(0, s.edits().length());
        assertEquals(4, s.watching("1").getInt("progress"));
    }

    @Test
    public void takesOverWhatWasChangedSomewhereElse() throws Exception {
        WidgetState s = state();
        s.count("1", 1, NOW);
        s.mark(1, "sent");
        s.refresh(new JSONArray("[{id:'7',title:'Seven',progress:1},{id:'1',progress:7,episodes:12}]"));
        assertEquals("sent before, and counted on somewhere else since", 7, s.watching("1").getInt("progress"));
        assertNull(s.watching("2"));
        assertEquals("Seven", s.list("watching").getJSONObject(1).getString("title"));
        assertEquals("what airs next is kept", 6, s.watching("1").getJSONObject("next").getInt("episode"));
    }

    @Test
    public void aGuestCanSaveButNotCount() throws Exception {
        WidgetState s = new WidgetState(new JSONObject());
        s.set(lists("").put("account", new JSONObject("{id:'',mal:false,ani:false}")));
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
