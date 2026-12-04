async function fetchRecommendations(songId) {
  const response = await fetch(`/api/recommendations?songId=${encodeURIComponent(songId)}`);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not load recommendations.");
  return result;
}

async function fetchComparison(songA, songB) {
  const query = new URLSearchParams({ songA, songB });
  const response = await fetch(`/api/compare?${query}`);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not compare these songs.");
  return result;
}

export { fetchComparison, fetchRecommendations };
