/** AniList's constants as words: "NOT_YET_RELEASED" -> "Not Yet Released". */
export const words = (s) => (['TV', 'OVA', 'ONA'].includes(s) ? s : s?.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^Tv\b/, 'TV'));
