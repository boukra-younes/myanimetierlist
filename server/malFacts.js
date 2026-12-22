/** What MyAnimeList says about one show: { status, facts }. */
export async function malFacts(id, env, fetchImpl, timeout = 8000) {
  const res = await fetchImpl(`https://api.myanimelist.net/v2/anime/${id}?fields=alternative_titles,mean,rank,num_list_users,average_episode_duration,num_episodes`, {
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
  } };
}
