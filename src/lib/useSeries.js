import { useEffect, useMemo, useState } from 'react';
import { getSeriesRecords } from './anilist.js';
import { buildSeries } from './series.js';

/** Which series each of `ids` belongs to. Loads only while `enabled`; null until known. */
export function useSeries(ids, enabled, same) {
  const key = enabled ? [...ids].sort().join(',') : '';
  const [state, setState] = useState({ records: null, busy: '', error: '' });
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    setState((s) => ({ ...s, error: '' }));
    getSeriesRecords(key.split(','), (done, total) => live && setState((s) => ({ ...s, busy: `Grouping series ${done} of ${total}…` })), (records) => live && setState((s) => ({ ...s, records })))
      .then((records) => live && setState({ records, busy: '', error: '' }))
      .catch(() => live && setState((s) => ({ ...s, busy: '', error: 'Could not reach AniList to group the series. Showing what is known.' })));
    return () => { live = false; };
  }, [key]);
  const sameKey = JSON.stringify(same ?? []);
  const series = useMemo(() => (key && state.records ? buildSeries(state.records, key.split(','), JSON.parse(sameKey)) : null), [key, state.records, sameKey]);
  return { series, records: key ? state.records : null, busy: enabled ? state.busy : '', error: enabled ? state.error : '' };
}
