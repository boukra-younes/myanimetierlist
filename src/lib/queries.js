// GraphQL documents sent to AniList.
const BASIC = "id idMal type title { romaji english } coverImage { large } seasonYear season startDate { year } format status episodes genres averageScore popularity isAdult";
const TAGS = "tags { name rank category isMediaSpoiler isGeneralSpoiler isAdult }";
const RELATIONS = `relations { edges { relationType(version: 2) node { ${BASIC} } } }`;

export const DETAILS_QUERY = `query ($id: Int, $idMal: Int) {
  Page(page: 1, perPage: 1) {
    media(id: $id, idMal: $idMal, type: ANIME) {
      ${BASIC} ${TAGS} ${RELATIONS}
      title { native } synonyms description(asHtml: false) siteUrl
      studios(isMain: true) { nodes { name } }
    }
  }
}`;

/** What recommendations need to know about the shows someone liked. */
export const SEEDS_QUERY = `query ($ids: [Int], $perPage: Int) {
  Page(page: 1, perPage: $perPage) {
    media(idMal_in: $ids, type: ANIME) {
      ${BASIC} ${TAGS} ${RELATIONS}
      recommendations(sort: [RATING_DESC], page: 1, perPage: 6) { nodes { rating mediaRecommendation { ${BASIC} ${TAGS} } } }
    }
  }
}`;

export const DISCOVER_QUERY = `query ($genres: [String]) {
  Page(page: 1, perPage: 40) {
    media(genre_in: $genres, type: ANIME, isAdult: false, popularity_greater: 20000, sort: [SCORE_DESC]) {
      ${BASIC} ${TAGS}
      relations { edges { relationType(version: 2) node { id idMal type } } }
    }
  }
}`;

export const BROWSE_QUERY = `query ($page: Int, $genre: String, $year: Int, $format: MediaFormat) {
  Page(page: $page, perPage: 25) {
    pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, genre: $genre, seasonYear: $year, format: $format, popularity_greater: 3000, sort: [POPULARITY_DESC]) {
      ${BASIC} description(asHtml: false) siteUrl
      studios(isMain: true) { nodes { name } }
    }
  }
}`;

export const SEASON_QUERY = `query ($season: MediaSeason, $year: Int, $page: Int) {
  Page(page: $page, perPage: 30) {
    pageInfo { hasNextPage }
    media(season: $season, seasonYear: $year, type: ANIME, isAdult: false, sort: [POPULARITY_DESC]) {
      ${BASIC}
      siteUrl nextAiringEpisode { episode airingAt } startDate { year month day }
      studios(isMain: true) { nodes { name } }
      relations { edges { relationType(version: 2) node { id idMal type title { romaji english } } } }
    }
  }
}`;
