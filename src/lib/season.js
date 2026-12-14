export const SEASONS = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
export const currentSeason = (date = new Date()) => ({ season: SEASONS[Math.floor(date.getMonth() / 3)], year: date.getFullYear() });
export function shiftSeason({ season, year }, by) {
  const n = year * 4 + SEASONS.indexOf(season) + by;
  return { season: SEASONS[((n % 4) + 4) % 4], year: Math.floor(n / 4) };
}
