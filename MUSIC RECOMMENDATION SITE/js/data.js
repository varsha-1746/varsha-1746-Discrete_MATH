async function loadSongs() {
  const response = await fetch("/api/songs");
  if (!response.ok) throw new Error(`Music library unavailable (${response.status}).`);
  const songs = await response.json();
  if (!Array.isArray(songs)) throw new TypeError("The music library response is invalid.");
  return songs;
}

export { loadSongs };
