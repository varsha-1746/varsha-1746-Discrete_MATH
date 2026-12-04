function filterSongs(songs, query = "", filters = {}) {
  const search = String(query).trim().toLocaleLowerCase();
  const language = String(filters.language || "").toLocaleLowerCase();
  const genre = String(filters.genre || "").toLocaleLowerCase();
  const mood = String(filters.mood || "").toLocaleLowerCase();

  return songs.filter((song) => {
    const matchesText = !search
      || song.title.toLocaleLowerCase().includes(search)
      || song.artist.toLocaleLowerCase().includes(search);
    return matchesText
      && (!language || song.language.toLocaleLowerCase() === language)
      && (!genre || song.genre.toLocaleLowerCase() === genre)
      && (!mood || song.mood.toLocaleLowerCase() === mood);
  });
}

let playlistSequence = 0;

function toggleFavorite(favorites, songId) {
  const updated = new Set(favorites);
  if (updated.has(songId)) updated.delete(songId);
  else updated.add(songId);
  return updated;
}

function createPlaylist(name, firstSongId = "") {
  const trimmedName = String(name).trim();
  if (!trimmedName) throw new TypeError("Playlist names cannot be empty.");
  return {
    id: `playlist-${Date.now()}-${++playlistSequence}`,
    name: trimmedName,
    songIds: firstSongId ? [firstSongId] : [],
  };
}

function addSongToPlaylist(playlists, playlistId, songId) {
  return playlists.map((playlist) => (
    playlist.id === playlistId && !playlist.songIds.includes(songId)
      ? { ...playlist, songIds: [...playlist.songIds, songId] }
      : playlist
  ));
}

function removePlaylist(playlists, playlistId) {
  return playlists.filter((playlist) => playlist.id !== playlistId);
}

export { addSongToPlaylist, createPlaylist, filterSongs, removePlaylist, toggleFavorite };
