// Saves the workspace to the account. Never reports "saved" before the server confirms.
import { migrateAny, mergeWorkspaces } from '../../shared/schema.js';

export function createSync({ api, getWorkspace, applyWorkspace, onStatus, delay = 1000, retry = 15000 }) {
  let rev = 0, synced = null, loaded = false, busy = false, stopped = false, timer = null;

  const schedule = (ms) => { clearTimeout(timer); if (!stopped) timer = setTimeout(run, ms); };

  function mergeIn(remote) {
    rev = remote.rev;
    const theirs = migrateAny(remote.workspace);
    if (!theirs) { if (remote.workspace) throw new Error('merge'); return; }
    applyWorkspace(mergeWorkspaces(getWorkspace(), theirs));
    synced = JSON.stringify(theirs);
  }

  async function run() {
    if (busy || stopped) return;
    busy = true;
    try {
      if (!loaded) {
        const { status, body } = await api.load();
        if (stopped) return;
        if (status === 200) mergeIn(body);
        else if (status !== 404) return fail(status, body);
        loaded = true;
        if (status === 200 && JSON.stringify(getWorkspace()) === synced) return onStatus('loaded');
      }
      for (let attempt = 0; attempt < 4; attempt++) {
        const ws = getWorkspace();
        const text = JSON.stringify(ws);
        if (text === synced) return onStatus('saved');
        onStatus('saving');
        const { status, body } = await api.save(rev, ws);
        if (stopped) return;
        if (status === 200) {
          rev = body.rev;
          synced = text;
          if (JSON.stringify(getWorkspace()) === text) return onStatus('saved');
          onStatus('dirty');
          return schedule(delay);
        }
        if (status !== 409 || body?.rev === undefined) return fail(status, body);
        mergeIn(body);
      }
      fail(409, { error: 'another device keeps saving' });
    } catch (error) {
      if (error.message === 'merge') return onStatus('mergefail');
      onStatus('offline');
      schedule(retry);
    } finally { busy = false; }
  }

  function fail(status, body) {
    if (status === 401) return onStatus('loggedout');
    onStatus('error', body?.error ?? `server error ${status}`);
    if (status !== 400 && status !== 413) schedule(retry);
  }

  return {
    start: () => run(),
    changed() {
      if (loaded && JSON.stringify(getWorkspace()) === synced) return;
      onStatus('dirty');
      schedule(delay);
    },
    online: () => schedule(0),
    /** Saves what is waiting now instead of in a moment. */
    flush() { if (loaded && timer && JSON.stringify(getWorkspace()) !== synced) { clearTimeout(timer); run(); } },
    /** Reads the account again and brings in what other devices saved meanwhile. */
    reload() { if (loaded && !busy) { loaded = false; schedule(0); } },
    rev: () => rev,
    stop() { stopped = true; clearTimeout(timer); },
  };
}
