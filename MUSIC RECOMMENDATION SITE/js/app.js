import { loadSongs } from "./data.js";
import { addSongToPlaylist, createPlaylist, filterSongs, removePlaylist, toggleFavorite as updateFavoriteSet } from "./library.js";
import { fetchComparison, fetchRecommendations } from "./recommendations.js";
import { createPlayer } from "./player.js";

const $ = (selector, root = document) => root.querySelector(selector);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

const TRENDING_IDS = ["S015", "S011", "S027", "S036", "S007", "S041", "S092", "S023"];
const ARTIST_SPOTLIGHT = ["A. R. Rahman", "Arijit Singh", "Anirudh Ravichander", "Sid Sriram", "Coldplay", "Ed Sheeran"];
const CURATED_PLAYLISTS = [
  { id: "after-hours", name: "After hours, softly", description: "For the long way home.", mood: "Dreamy", color: "lilac", songs: ["S014", "S006", "S048", "S018"] },
  { id: "golden-hour", name: "Golden hour glow", description: "A little warmth, wherever you are.", mood: "Uplifting", color: "gold", songs: ["S020", "S007", "S027", "S012"] },
  { id: "full-volume", name: "Full volume feelings", description: "For every room that needs a beat.", mood: "Energetic", color: "electric", songs: ["S003", "S011", "S035", "S042"] },
];
const PAGE_SIZE = 20;

let songs = [];
let player;
let visibleSongs = PAGE_SIZE;
let activeLibraryTab = "favorites";
let openPlaylistId = "";
let toastTimeout;
let detailRequest = 0;
let recommendationRequest = 0;

function readStorage(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch (error) {
    console.warn(`Could not read ${key} from local storage.`, error);
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`Could not save ${key} to local storage.`, error);
    notify("Your browser couldn’t save this change.");
  }
}

const savedFavorites = readStorage("sonora:favorites", []);
let favorites = new Set(Array.isArray(savedFavorites) ? savedFavorites : []);
let playlists = readStorage("sonora:playlists", []);
let recentlySelected = readStorage("sonora:recently-selected", []);

function findSong(id) {
  return songs.find((song) => song.id === id);
}

function formatSongImage(song) {
  return escapeHTML(song.artwork || "");
}

function songCard(song, index = 0, compact = false) {
  const isFavorite = favorites.has(song.id);
  const audioAvailable = Boolean(song.audioPreview);
  return `<article class="song-card ${compact ? "song-card-compact" : ""}" style="--card-index:${index}">
    <div class="song-card-art">
      <button class="artwork-button" type="button" data-action="details" data-song-id="${escapeHTML(song.id)}" aria-label="View ${escapeHTML(song.title)} details">
        <img src="${formatSongImage(song)}" alt="" loading="lazy">
        <span class="artwork-overlay"></span>
        <span class="artwork-open">↗</span>
      </button>
      <button class="card-favorite ${isFavorite ? "is-favorite" : ""}" type="button" data-action="favorite" data-song-id="${escapeHTML(song.id)}" aria-label="${isFavorite ? "Remove from" : "Add to"} favourites" aria-pressed="${isFavorite}">${isFavorite ? "♥" : "♡"}</button>
      <button class="card-play ${audioAvailable ? "" : "preview-unavailable"}" type="button" data-action="play" data-song-id="${escapeHTML(song.id)}" aria-label="${audioAvailable ? "Play" : "Preview unavailable"} ${escapeHTML(song.title)}" title="${audioAvailable ? "Play preview" : "Audio preview unavailable"}" ${audioAvailable ? "" : "disabled"}>▶</button>
    </div>
    <div class="song-card-meta"><span>${escapeHTML(song.language)}</span><i>·</i><span>${escapeHTML(song.genre)}</span></div>
    <button class="song-card-title" type="button" data-action="details" data-song-id="${escapeHTML(song.id)}">${escapeHTML(song.title)}</button>
    <div class="song-card-bottom"><span>${escapeHTML(song.artist)}</span><button type="button" data-action="add" data-song-id="${escapeHTML(song.id)}" aria-label="Add ${escapeHTML(song.title)} to a playlist" title="Add to playlist">＋</button></div>
  </article>`;
}

function renderSongCards(target, entries, compact = false) {
  target.innerHTML = entries.map((song, index) => songCard(song, index, compact)).join("");
}

function fillSelect(select, values, placeholder) {
  select.innerHTML = `<option value="">${escapeHTML(placeholder)}</option>${values.map((value) => `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join("")}`;
}

function setupDataset() {
  const languages = [...new Set(songs.map((song) => song.language))].sort();
  const genres = [...new Set(songs.map((song) => song.genre))].sort();
  const moods = [...new Set(songs.map((song) => song.mood))].sort();
  fillSelect($("#language-filter"), languages, "All languages");
  fillSelect($("#genre-filter"), genres, "All genres");
  fillSelect($("#mood-filter"), moods, "All moods");
  fillSelect($("#recommendation-source"), songs.map((song) => `${song.title} — ${song.artist}`), "Choose a starting song");
  $("#recommendation-source").querySelectorAll("option").forEach((option, index) => {
    if (index > 0) option.value = songs[index - 1].id;
  });
  for (const [selector, placeholder] of [
    ["#compare-song-a", "Choose a song"],
    ["#compare-song-b", "Choose another song"],
  ]) {
    fillSelect($(selector), songs.map((song) => `${song.title} — ${song.artist}`), placeholder);
    $(selector).querySelectorAll("option").forEach((option, index) => {
      if (index > 0) option.value = songs[index - 1].id;
    });
  }
  fillSelect($("#playlist-first-song"), songs.map((song) => `${song.title} — ${song.artist}`), "Start with an empty playlist");
  $("#playlist-first-song").querySelectorAll("option").forEach((option, index) => {
    if (index > 0) option.value = songs[index - 1].id;
  });
  $("#song-total").textContent = songs.length;
  $("#language-chips").innerHTML = ["All", ...languages].map((language, index) => (
    `<button class="language-chip ${index === 0 ? "active" : ""}" type="button" data-language="${index === 0 ? "" : escapeHTML(language)}">${escapeHTML(language)}</button>`
  )).join("");
}

function renderHero() {
  const featured = findSong(TRENDING_IDS[0]) || songs[0];
  if (!featured) return;
  $("#hero-title").textContent = featured.title;
  $("#hero-artist").textContent = `${featured.artist} · ${featured.language}`;
  $("#hero-artwork").src = featured.artwork;
  $("#hero-backdrop").style.backgroundImage = `url("${featured.artwork}")`;
  $("#hero-feature").dataset.songId = featured.id;
}

function renderTrending() {
  const trending = TRENDING_IDS.map(findSong).filter(Boolean);
  renderSongCards($("#trending-grid"), trending.slice(0, 5));
}

function renderArtists() {
  $("#artist-row").innerHTML = ARTIST_SPOTLIGHT.map((artist, index) => {
    const first = songs.find((song) => song.artist === artist);
    if (!first) return "";
    return `<button class="artist-card" type="button" data-artist="${escapeHTML(artist)}" style="--artist-index:${index}">
      <span class="artist-image"><img src="${formatSongImage(first)}" alt="" loading="lazy"><i>↗</i></span>
      <strong>${escapeHTML(artist)}</strong><span>${escapeHTML(first.language)} artist</span>
    </button>`;
  }).join("");
}

function renderRecentlyAdded() {
  renderSongCards($("#recent-grid"), songs.slice(-5).reverse());
}

function getFilters() {
  return {
    language: $("#language-filter").value,
    genre: $("#genre-filter").value,
    mood: $("#mood-filter").value,
  };
}

function renderBrowse() {
  const filtered = filterSongs(songs, $("#song-search").value, getFilters());
  renderSongCards($("#browse-grid"), filtered.slice(0, visibleSongs));
  $("#browse-empty").hidden = filtered.length !== 0;
  $("#load-more").hidden = filtered.length <= visibleSongs;
  $("#load-more").innerHTML = `Load more songs <span>↓</span><small>${Math.max(0, filtered.length - visibleSongs)} left</small>`;
}

function renderSuggestions() {
  const query = $("#song-search").value.trim().toLocaleLowerCase();
  const suggestions = $("#search-suggestions");
  if (query.length < 2) {
    suggestions.hidden = true;
    return;
  }
  const matches = filterSongs(songs, query).slice(0, 5);
  suggestions.innerHTML = matches.length
    ? matches.map((song) => `<button type="button" class="suggestion-item" data-suggestion-id="${escapeHTML(song.id)}"><img src="${formatSongImage(song)}" alt=""><span><strong>${escapeHTML(song.title)}</strong><small>${escapeHTML(song.artist)}</small></span><i>↗</i></button>`).join("")
    : `<span class="suggestion-empty">No matches yet</span>`;
  suggestions.hidden = false;
}

function renderLanguageChips() {
  const current = $("#language-filter").value;
  $("#language-chips").querySelectorAll(".language-chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.language === current);
  });
}

function saveFavorites() {
  writeStorage("sonora:favorites", [...favorites]);
  $("#favorite-count").textContent = favorites.size;
}

function savePlaylists() {
  writeStorage("sonora:playlists", playlists);
  $("#playlist-count").textContent = playlists.length;
}

function selectedLibrarySongs() {
  if (openPlaylistId) {
    const playlist = playlists.find((entry) => entry.id === openPlaylistId);
    return playlist ? playlist.songIds.map(findSong).filter(Boolean) : [];
  }
  if (activeLibraryTab === "playlists") return [];
  if (activeLibraryTab === "recent") return recentlySelected.map(findSong).filter(Boolean);
  return [...favorites].map(findSong).filter(Boolean);
}

function renderLibrary() {
  const content = $("#library-content");
  const empty = $("#library-empty");
  if (activeLibraryTab === "playlists" && !openPlaylistId) {
    if (!playlists.length) {
      content.innerHTML = "";
      empty.textContent = "Your playlists will show up here when you create one.";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    content.innerHTML = `<div class="user-playlist-grid">${playlists.map((playlist, index) => {
      const cover = findSong(playlist.songIds[0]) || songs[index];
      return `<article class="user-playlist-card">
        <button class="user-playlist-open" type="button" data-open-playlist="${escapeHTML(playlist.id)}">
          <span class="user-playlist-cover"><img src="${formatSongImage(cover)}" alt=""><i>↗</i></span>
          <span class="user-playlist-copy"><strong>${escapeHTML(playlist.name)}</strong><small>${playlist.songIds.length} ${playlist.songIds.length === 1 ? "song" : "songs"}</small></span>
        </button>
        <button class="playlist-menu" type="button" data-delete-playlist="${escapeHTML(playlist.id)}" aria-label="Delete ${escapeHTML(playlist.name)}">×</button>
      </article>`;
    }).join("")}</div>`;
    return;
  }
  const entries = selectedLibrarySongs();
  empty.textContent = openPlaylistId
    ? "This playlist is empty. Add a song from Browse."
    : activeLibraryTab === "recent"
      ? "Songs you select will appear here."
      : "Save a song you love and it’ll be waiting here.";
  empty.hidden = entries.length > 0;
  content.innerHTML = `${openPlaylistId ? `<button class="back-link" type="button" id="back-to-playlists">← All playlists</button>` : ""}<div class="song-grid browse-grid">${entries.map((song, index) => songCard(song, index)).join("")}</div>`;
}

function rememberSong(song) {
  recentlySelected = [song.id, ...recentlySelected.filter((id) => id !== song.id)].slice(0, 12);
  writeStorage("sonora:recently-selected", recentlySelected);
}

function syncPlayerFavorite() {
  const current = player?.currentSong;
  if (!current) return;
  const button = $("#player-like");
  const saved = favorites.has(current.id);
  button.textContent = saved ? "♥" : "♡";
  button.classList.toggle("is-favorite", saved);
  button.disabled = false;
  button.setAttribute("aria-label", saved ? "Remove current song from favourites" : "Save current song");
}

function toggleFavorite(song) {
  const wasSaved = favorites.has(song.id);
  favorites = updateFavoriteSet(favorites, song.id);
  if (wasSaved) {
    notify("Removed from your favourites.");
  } else {
    notify("Added to your favourites.");
  }
  saveFavorites();
  renderBrowse();
  renderTrending();
  renderRecentlyAdded();
  renderLibrary();
  if ($("#song-dialog").open) showSongDetails(song);
  syncPlayerFavorite();
}

function selectSong(song) {
  if (!song) return;
  player.selectSong(song);
  player.currentSong = song;
  rememberSong(song);
  syncPlayerFavorite();
}

async function showSongDetails(song) {
  if (!song) return;
  const requestId = ++detailRequest;
  selectSong(song);
  const container = $("#song-detail-content");
  container.innerHTML = `<div class="detail-hero"><img src="${formatSongImage(song)}" alt=""><div><p class="eyebrow">${escapeHTML(song.language)} · ${escapeHTML(song.genre)}</p><h2 id="detail-title">${escapeHTML(song.title)}</h2><p>${escapeHTML(song.artist)}</p><button class="button button-primary" type="button" data-action="play" data-song-id="${escapeHTML(song.id)}" ${song.audioPreview ? "" : "disabled"}><span>▶</span> ${song.audioPreview ? "Play preview" : "Preview unavailable"}</button><button class="detail-save ${favorites.has(song.id) ? "is-favorite" : ""}" type="button" data-action="favorite" data-song-id="${escapeHTML(song.id)}">${favorites.has(song.id) ? "♥ Saved" : "♡ Save song"}</button></div></div>
    <div class="detail-facts"><span><small>LANGUAGE</small><strong>${escapeHTML(song.language)}</strong></span><span><small>GENRE</small><strong>${escapeHTML(song.genre)}</strong></span><span><small>MOOD</small><strong>${escapeHTML(song.mood)}</strong></span></div>
    <div class="detail-related-head"><div><p class="eyebrow">KEEP THE FEELING GOING</p><h3>More like this</h3></div><button class="text-action" type="button" data-action="recommend" data-song-id="${escapeHTML(song.id)}">Find more ↗</button></div>
    <div class="detail-related" id="detail-related"><div class="mini-loading"><i></i><i></i><i></i></div></div>`;
  if (!$("#song-dialog").open) $("#song-dialog").showModal();
  try {
    const related = await fetchRecommendations(song.id);
    if (requestId !== detailRequest || !$("#song-dialog").open || !$("#detail-related")) return;
    $("#detail-related").innerHTML = related.slice(0, 4).map((entry) => `<button class="related-song" type="button" data-action="details" data-song-id="${escapeHTML(entry.id)}"><img src="${formatSongImage(entry)}" alt=""><span><strong>${escapeHTML(entry.title)}</strong><small>${escapeHTML(entry.artist)}</small></span><i>↗</i></button>`).join("");
  } catch (error) {
    if ($("#song-dialog").open) $("#detail-related").innerHTML = `<p class="inline-error">${escapeHTML(error.message)}</p>`;
  }
}

async function renderRecommendations(songId) {
  const song = findSong(songId);
  if (!song) return;
  const requestId = ++recommendationRequest;
  const container = $("#recommendation-content");
  $("#recommendation-error").hidden = true;
  container.innerHTML = `<div class="recommend-loading"><span class="loading-orb"></span><strong>Finding your next favourite...</strong></div>`;
  selectSong(song);
  try {
    const recommendations = await fetchRecommendations(song.id);
    if (requestId !== recommendationRequest) return;
    container.innerHTML = `<div class="recommendation-selected"><div class="selected-cover"><img src="${formatSongImage(song)}" alt=""></div><div><span>STARTING WITH</span><strong>${escapeHTML(song.title)}</strong><small>${escapeHTML(song.artist)} · ${escapeHTML(song.language)}</small></div><button class="text-action" type="button" data-action="details" data-song-id="${escapeHTML(song.id)}">Song details ↗</button></div>
      <div class="recommendation-result-heading"><div><p class="eyebrow">PICKED FOR YOU</p><h3>Keep the <span>good music going.</span></h3></div><span>${recommendations.length} SONGS</span></div>
      <div class="song-grid recommendation-grid">${recommendations.map((entry, index) => songCard(entry, index)).join("")}</div>`;
  } catch (error) {
    if (requestId !== recommendationRequest) return;
    container.innerHTML = "";
    $("#recommendation-error").textContent = error.message;
    $("#recommendation-error").hidden = false;
  }
}

async function renderComparison() {
  const songAId = $("#compare-song-a").value;
  const songBId = $("#compare-song-b").value;
  const error = $("#compare-error");
  const container = $("#compare-result");
  if (!songAId || !songBId) {
    error.textContent = "Choose two songs to compare.";
    error.hidden = false;
    return;
  }
  error.hidden = true;
  container.innerHTML = `<div class="recommend-loading"><span class="loading-orb"></span><strong>Comparing song features...</strong></div>`;
  try {
    const result = await fetchComparison(songAId, songBId);
    const percentage = Math.round(result.score * 100);
    const shared = result.sharedFeatures.length
      ? result.sharedFeatures.map((feature) => {
        const [category, ...values] = feature.split(":");
        const label = `${category[0].toUpperCase()}${category.slice(1)} · ${values.join(":")}`;
        return `<span class="feature-pill">${escapeHTML(label)}</span>`;
      }).join("")
      : `<span class="no-shared-features">No shared details in this feature set yet.</span>`;
    container.innerHTML = `<div class="comparison-summary">
      <div class="comparison-song"><span>SONG A</span><strong>${escapeHTML(findSong(songAId).title)}</strong><small>${escapeHTML(findSong(songAId).artist)}</small></div>
      <div class="comparison-score"><strong>${percentage}<small>%</small></strong><span>SIMILARITY</span><div class="score-track" role="meter" aria-label="Similarity score" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percentage}"><i style="width:${percentage}%"></i></div></div>
      <div class="comparison-song comparison-song-right"><span>SONG B</span><strong>${escapeHTML(findSong(songBId).title)}</strong><small>${escapeHTML(findSong(songBId).artist)}</small></div>
    </div><div class="shared-features"><div><p class="eyebrow">THE OVERLAP</p><h4>${result.sharedFeatures.length} shared ${result.sharedFeatures.length === 1 ? "feature" : "features"} <span>· ${result.totalFeatures} distinct</span></h4></div><div class="feature-pills">${shared}</div></div>`;
  } catch (comparisonError) {
    container.innerHTML = "";
    error.textContent = comparisonError.message;
    error.hidden = false;
  }
}

function showPageFromHash() {
  const fragment = window.location.hash.slice(1);
  const pageByFragment = {
    collection: "collection",
    similarity: "similarity",
    experience: "experience",
    home: "collection",
    discover: "collection",
    "method-overview": "collection",
    trending: "collection",
    browse: "collection",
    recommendations: "experience",
    "recently-added": "experience",
    library: "experience",
  };
  const page = pageByFragment[fragment] || "collection";
  document.querySelectorAll(".app-page").forEach((element) => {
    element.hidden = element.dataset.page !== page;
  });
  document.querySelectorAll("[data-page-link]").forEach((link) => {
    const active = link.dataset.pageLink === page;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  $("#primary-nav").classList.remove("nav-open");
  if (fragment && pageByFragment[fragment] && !["collection", "similarity", "experience"].includes(fragment)) {
    requestAnimationFrame(() => document.getElementById(fragment)?.scrollIntoView({ behavior: "smooth" }));
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function renderCuratedPlaylists() {
  $("#curated-playlists").innerHTML = CURATED_PLAYLISTS.map((playlist, index) => {
    const covers = playlist.songs.map(findSong).filter(Boolean).slice(0, 4);
    return `<button class="curated-card curated-${playlist.color}" type="button" data-curated-id="${escapeHTML(playlist.id)}" style="--card-index:${index}">
      <span class="curated-cover">${covers.map((song) => `<img src="${formatSongImage(song)}" alt="">`).join("")}</span>
      <span class="curated-copy"><small>${escapeHTML(playlist.mood)} · SONORA MIX</small><strong>${escapeHTML(playlist.name)}</strong><span>${escapeHTML(playlist.description)}</span></span>
      <span class="curated-play">▶</span>
    </button>`;
  }).join("");
}

function renderCuratedTracks(playlist) {
  const target = $("#curated-playlist-tracks");
  if (!target) return;
  const entries = playlist.songs.map(findSong).filter(Boolean);
  target.innerHTML = `<div class="curated-track-heading"><div><p class="eyebrow">SONORA MIX</p><h3>${escapeHTML(playlist.name)}</h3></div><button class="text-action" id="close-curated" type="button">Close ×</button></div><div class="song-grid browse-grid">${entries.map((song, index) => songCard(song, index)).join("")}</div>`;
  target.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function openCreatePlaylist() {
  $("#playlist-form").reset();
  $("#playlist-dialog").showModal();
}

function openAddToPlaylist(songId) {
  if (!playlists.length) {
    openCreatePlaylist();
    notify("Create a playlist first, then add your song.");
    return;
  }
  $("#add-song-id").value = songId;
  fillSelect($("#playlist-choice"), playlists.map((playlist) => playlist.name), "Choose a playlist");
  $("#playlist-choice").querySelectorAll("option").forEach((option, index) => {
    if (index > 0) option.value = playlists[index - 1].id;
  });
  $("#add-dialog").showModal();
}

function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("toast-visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("toast-visible"), 2600);
}

function updateLibraryTabs() {
  document.querySelectorAll(".library-tab").forEach((tab) => {
    const active = tab.dataset.libraryTab === activeLibraryTab;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  renderLibrary();
}

function bindEvents() {
  const search = $("#song-search");
  search.addEventListener("input", () => {
    visibleSongs = PAGE_SIZE;
    renderBrowse();
    renderSuggestions();
  });
  search.addEventListener("focus", renderSuggestions);
  ["language-filter", "genre-filter", "mood-filter"].forEach((id) => {
    $(`#${id}`).addEventListener("change", () => {
      visibleSongs = PAGE_SIZE;
      renderBrowse();
      renderLanguageChips();
    });
  });
  $("#language-chips").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-language]");
    if (!chip) return;
    $("#language-filter").value = chip.dataset.language;
    visibleSongs = PAGE_SIZE;
    renderBrowse();
    renderLanguageChips();
  });
  $("#load-more").addEventListener("click", () => {
    visibleSongs += PAGE_SIZE;
    renderBrowse();
  });
  $("#search-suggestions").addEventListener("click", (event) => {
    const suggestion = event.target.closest("[data-suggestion-id]");
    if (!suggestion) return;
    search.value = findSong(suggestion.dataset.suggestionId).title;
    $("#search-suggestions").hidden = true;
    visibleSongs = PAGE_SIZE;
    renderBrowse();
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-field")) $("#search-suggestions").hidden = true;
    const action = event.target.closest("[data-action]");
    if (action) handleAction(action.dataset.action, action.dataset.songId);
    const mood = event.target.closest("[data-mood]");
    if (mood) {
      $("#mood-filter").value = mood.dataset.mood;
      visibleSongs = PAGE_SIZE;
      renderBrowse();
      $("#browse").scrollIntoView({ behavior: "smooth" });
    }
    const artist = event.target.closest("[data-artist]");
    if (artist) {
      search.value = artist.dataset.artist;
      visibleSongs = PAGE_SIZE;
      renderBrowse();
      $("#browse").scrollIntoView({ behavior: "smooth" });
    }
    const curated = event.target.closest("[data-curated-id]");
    if (curated) {
      const playlist = CURATED_PLAYLISTS.find((entry) => entry.id === curated.dataset.curatedId);
      if (playlist) renderCuratedTracks(playlist);
    }
    const userPlaylist = event.target.closest("[data-open-playlist]");
    if (userPlaylist) {
      openPlaylistId = userPlaylist.dataset.openPlaylist;
      activeLibraryTab = "playlists";
      updateLibraryTabs();
      $("#library").scrollIntoView({ behavior: "smooth" });
    }
    const deletePlaylist = event.target.closest("[data-delete-playlist]");
    if (deletePlaylist) {
      event.preventDefault();
      event.stopPropagation();
      playlists = removePlaylist(playlists, deletePlaylist.dataset.deletePlaylist);
      openPlaylistId = "";
      savePlaylists();
      renderLibrary();
      notify("Playlist removed.");
    }
    if (event.target.closest("#close-curated")) $("#curated-playlist-tracks").innerHTML = "";
    if (event.target.closest("#back-to-playlists")) {
      openPlaylistId = "";
      renderLibrary();
    }
  });
  $("#recommendation-source").addEventListener("change", (event) => {
    if (event.target.value) renderRecommendations(event.target.value);
  });
  $("#compare-submit").addEventListener("click", renderComparison);
  $("#hero-feature").addEventListener("click", () => showSongDetails(findSong($("#hero-feature").dataset.songId)));
  $("#profile-button").addEventListener("click", () => { window.location.hash = "#library"; });
  window.addEventListener("hashchange", showPageFromHash);
  $("#mobile-menu-toggle").addEventListener("click", (event) => {
    const open = $("#primary-nav").classList.toggle("nav-open");
    event.currentTarget.setAttribute("aria-expanded", String(open));
    event.currentTarget.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  });
  document.querySelectorAll(".nav-item").forEach((link) => link.addEventListener("click", () => {
    $("#primary-nav").classList.remove("nav-open");
    $("#mobile-menu-toggle").setAttribute("aria-expanded", "false");
  }));
  $("#create-playlist").addEventListener("click", openCreatePlaylist);
  $("#create-playlist-top").addEventListener("click", openCreatePlaylist);
  $("#playlist-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("#playlist-name").value.trim();
    if (!name) return;
    const songId = $("#playlist-first-song").value;
    const playlist = createPlaylist(name, songId);
    playlists = [playlist, ...playlists];
    writeStorage("sonora:playlists", playlists);
    activeLibraryTab = "playlists";
    openPlaylistId = playlist.id;
    updateLibraryTabs();
    $("#playlist-dialog").close();
    window.location.hash = "#library";
    notify("Your playlist is ready.");
  });
  $("#add-song-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const playlist = playlists.find((entry) => entry.id === $("#playlist-choice").value);
    const songId = $("#add-song-id").value;
    if (!playlist || !findSong(songId)) return;
    playlists = addSongToPlaylist(playlists, playlist.id, songId);
    writeStorage("sonora:playlists", playlists);
    renderLibrary();
    $("#add-dialog").close();
    notify(`Added to ${playlist.name}.`);
  });
  document.querySelectorAll(".library-tab").forEach((tab) => tab.addEventListener("click", () => {
    activeLibraryTab = tab.dataset.libraryTab;
    openPlaylistId = "";
    updateLibraryTabs();
  }));
  $("#player-like").addEventListener("click", () => {
    if (player.currentSong) toggleFavorite(player.currentSong);
  });
  document.querySelectorAll("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
  document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }));
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      search.focus();
      $("#browse").scrollIntoView({ behavior: "smooth" });
    }
  });
  document.addEventListener("error", (event) => {
    if (event.target instanceof HTMLImageElement) {
      event.target.classList.add("image-unavailable");
      event.target.removeAttribute("src");
    }
  }, true);
}

function handleAction(actionName, songId) {
  const song = findSong(songId);
  if (!song) return;
  if (actionName === "favorite") toggleFavorite(song);
  if (actionName === "details") showSongDetails(song);
  if (actionName === "play") {
    if (!song.audioPreview) {
      notify("No audio preview is available for this song.");
    } else {
      selectSong(song);
      $("#audio-element").play().catch((error) => notify(`Preview could not be played: ${error.message}`));
    }
  }
  if (actionName === "add") openAddToPlaylist(song.id);
  if (actionName === "recommend") {
    $("#recommendation-source").value = song.id;
    renderRecommendations(song.id);
    $("#song-dialog").close();
    window.location.hash = "#recommendations";
  }
}

async function init() {
  try {
    songs = await loadSongs();
    if (songs.length < 100) throw new Error("The music collection is incomplete.");
    player = createPlayer({ songs, audio: $("#audio-element") });
    setupDataset();
    renderHero();
    renderTrending();
    renderArtists();
    renderRecentlyAdded();
    renderBrowse();
    renderCuratedPlaylists();
    favorites = new Set([...favorites].filter((id) => songs.some((song) => song.id === id)));
    playlists = (Array.isArray(playlists) ? playlists : [])
      .filter((entry) => entry && typeof entry.name === "string" && typeof entry.id === "string")
      .map((entry) => ({
        ...entry,
        songIds: Array.isArray(entry.songIds) ? entry.songIds.filter((id) => songs.some((song) => song.id === id)) : [],
      }));
    recentlySelected = Array.isArray(recentlySelected) ? recentlySelected.filter((id) => songs.some((song) => song.id === id)) : [];
    saveFavorites();
    savePlaylists();
    writeStorage("sonora:recently-selected", recentlySelected);
    renderLibrary();
    bindEvents();
    showPageFromHash();
  } catch (error) {
    console.error(error);
    document.querySelector("main").innerHTML = `<section class="page-width load-error"><p class="eyebrow">SONORA IS HAVING A MOMENT</p><h1>Your music could not be loaded.</h1><p>${escapeHTML(error.message)} Check that the SONORA server is running, then refresh.</p></section>`;
  }
}

init();
