const FORMATS = { tv: 'TV', ova: 'OVA', ona: 'ONA', movie: 'MOVIE', special: 'SPECIAL', tv_special: 'SPECIAL', cm: 'SPECIAL', pv: 'SPECIAL', music: 'MUSIC' };
const AIRING = { finished_airing: 'FINISHED', currently_airing: 'RELEASING', not_yet_aired: 'NOT_YET_RELEASED' };
const RELATED = {
  sequel: 'SEQUEL', prequel: 'PREQUEL', side_story: 'SIDE_STORY', parent_story: 'PARENT', full_story: 'PARENT',
  summary: 'SUMMARY', spin_off: 'SPIN_OFF', alternative_version: 'ALTERNATIVE', alternative_setting: 'ALTERNATIVE',
};
/** What MyAnimeList relates a show to: [[type, other id, null]], with AniList's names for the types. Throws when it cannot be read. */
export async function malRelations(id, env, fetchImpl, timeout = 4000) {
  const res = await fetchImpl(`https://api.myanimelist.net/v2/anime/${id}?fields=related_anime`, { headers: { 'x-mal-client-id': env.MAL_CLIENT_ID }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()).related_anime ?? []).filter((r) => RELATED[r.relation_type] && r.node?.id).map((r) => [RELATED[r.relation_type], String(r.node.id), null]);
}

/** What MyAnimeList says about one show: { status, facts }. */
export async function malFacts(id, env, fetchImpl, timeout = 8000) {
  const res = await fetchImpl(`https://api.myanimelist.net/v2/anime/${id}?fields=alternative_titles,mean,rank,num_list_users,average_episode_duration,num_episodes,media_type,status,start_date`, {
    headers: { 'x-mal-client-id': env.MAL_CLIENT_ID }, signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) return { status: res.status };
  const d = await res.json();
  const title = d.alternative_titles?.en || d.title;
  // Length of an episode in minutes (MyAnimeList keeps seconds) and the episode count, when it knows them.
  const minutes = Number.isFinite(d.average_episode_duration) && d.average_episode_duration > 0 ? Math.round(d.average_episode_duration / 60) : 0;
  return { status: 200, facts: {
    mean: d.mean, rank: d.rank, members: d.num_list_users, ...(title && { title }),
    ...(minutes > 0 && { duration: minutes }), ...(d.num_episodes > 0 && { episodes: d.num_episodes }),
    ...(FORMATS[d.media_type] && { format: FORMATS[d.media_type] }), ...(AIRING[d.status] && { airing: AIRING[d.status] }),
    ...(/^\d{4}/.test(d.start_date ?? '') && { year: Number(d.start_date.slice(0, 4)) }),
  } };
}
