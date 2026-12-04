import { compareSets, createFeatureSet } from "./similarity.js";

function getRecommendations(selectedSong, songs, limit = 5) {
  if (!selectedSong) return [];
  const selectedFeatures = createFeatureSet(selectedSong);

  return songs
    .filter((song) => song.id !== selectedSong.id)
    .map((song) => ({
      song,
      score: compareSets(selectedFeatures, createFeatureSet(song)).score,
    }))
    .sort((a, b) => (
      b.score - a.score
      || a.song.title.trim().toLowerCase().localeCompare(b.song.title.trim().toLowerCase())
      || a.song.id.localeCompare(b.song.id)
    ))
    .slice(0, Math.max(0, limit))
    .map(({ song }) => song);
}

export { getRecommendations };
