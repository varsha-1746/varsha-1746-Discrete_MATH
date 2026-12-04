import test from "node:test";
import assert from "node:assert/strict";
import { addSongToPlaylist, createPlaylist, filterSongs, removePlaylist, toggleFavorite } from "../js/library.js";
import { compareSets, compareSongs, createFeatureSet } from "../backend/similarity.js";
import { getRecommendations } from "../backend/recommendations.js";
import { createServer, loadSongs } from "../server.js";

test("loads a complete dataset with unique IDs and artwork", async () => {
  const songs = await loadSongs();
  assert.equal(songs.length, 100);
  assert.equal(new Set(songs.map((song) => song.id)).size, songs.length);
  assert.ok(songs.every((song) => song.artwork && song.title && song.artist && song.language && song.genre && song.mood));
  assert.ok(songs.every((song) => Array.isArray(song.instruments) && Array.isArray(song.tags)));
  assert.deepEqual(new Set(songs.map((song) => song.language)), new Set(["Tamil", "English", "Hindi", "Malayalam", "Telugu", "Korean", "Spanish", "Japanese", "French"]));
});

test("searches song titles and artists case-insensitively", async () => {
  const songs = await loadSongs();
  assert.ok(filterSongs(songs, "blinding").some((song) => song.id === "S011"));
  assert.deepEqual(filterSongs(songs, "harris").map((song) => song.id), ["S001", "S002", "S059"]);
});

test("filters by language, genre, and mood independently and together", async () => {
  const songs = await loadSongs();
  assert.ok(filterSongs(songs, "", { language: "Malayalam" }).length > 0);
  assert.ok(filterSongs(songs, "", { genre: "Synth-pop" }).every((song) => song.genre === "Synth-pop"));
  assert.ok(filterSongs(songs, "", { mood: "Romantic" }).every((song) => song.mood === "Romantic"));
  assert.ok(filterSongs(songs, "", { language: "Tamil", genre: "Dance", mood: "Energetic" }).every(
    (song) => song.language === "Tamil" && song.genre === "Dance" && song.mood === "Energetic",
  ));
});

test("favourites and playlists support save, add, duplicate prevention, and removal", () => {
  const saved = toggleFavorite(new Set(), "S001");
  assert.ok(saved.has("S001"));
  assert.ok(!toggleFavorite(saved, "S001").has("S001"));

  const playlist = createPlaylist("  Late night  ", "S001");
  assert.equal(playlist.name, "Late night");
  assert.deepEqual(playlist.songIds, ["S001"]);
  const once = addSongToPlaylist([playlist], playlist.id, "S002");
  const twice = addSongToPlaylist(once, playlist.id, "S002");
  assert.deepEqual(twice[0].songIds, ["S001", "S002"]);
  assert.deepEqual(removePlaylist(twice, playlist.id), []);
});

test("normalizes feature labels and removes duplicates", () => {
  const features = createFeatureSet({
    language: " Tamil ", genre: "Pop", mood: "Romantic", artist: "Example",
    instruments: ["Piano", " piano ", null], tags: ["Love", "LOVE", ""],
  });
  assert.equal(features.size, 6);
  assert.ok(features.has("language:tamil"));
  assert.ok(features.has("instrument:piano"));
  assert.ok(features.has("tag:love"));
});

test("Jaccard calculations use set intersection and union, including empty sets", () => {
  const result = compareSets(
    new Set(["Tamil", "Pop", "Energetic", "Electronic"]),
    new Set(["Tamil", "Pop", "Energetic", "Acoustic"]),
  );
  assert.equal(result.score, 3 / 5);
  assert.equal(result.score * 100, 60);
  assert.equal(compareSets(new Set(), new Set()).score, 0);
});

test("song comparisons return the real shared features and total feature count", async () => {
  const songs = await loadSongs();
  const comparison = compareSongs(songs[0], songs[1]);
  assert.ok(comparison.sharedFeatures.includes("language:tamil"));
  assert.ok(comparison.sharedFeatures.includes("genre:film pop"));
  assert.equal(comparison.totalFeatures, new Set([
    ...createFeatureSet(songs[0]),
    ...createFeatureSet(songs[1]),
  ]).size);
  assert.equal(comparison.score, comparison.sharedFeatures.length / comparison.totalFeatures);
});

test("recommendations are unique, ranked by actual similarity, and limited to five", async () => {
  const songs = await loadSongs();
  const selected = songs.find((song) => song.id === "S001");
  const results = getRecommendations(selected, songs);
  assert.equal(results.length, 5);
  assert.ok(results.every((song) => song.id !== selected.id));
  const targetFeatures = createFeatureSet(selected);
  const scores = results.map((song) => compareSets(targetFeatures, createFeatureSet(song)).score);
  assert.ok(scores.every((score, index) => index === 0 || scores[index - 1] >= score));
  assert.equal(new Set(results.map((song) => song.id)).size, 5);
});

test("equal recommendation scores use title and then ID as stable tie-breakers", () => {
  const selected = { id: "S", title: "Start", artist: "A", language: "English", genre: "Pop", mood: "Happy" };
  const candidates = [
    { id: "Z", title: "Zulu", artist: "C", language: "English", genre: "Pop", mood: "Happy" },
    { id: "C", title: "Alpha", artist: "C", language: "English", genre: "Pop", mood: "Happy" },
    { id: "B", title: "Alpha", artist: "C", language: "English", genre: "Pop", mood: "Happy" },
  ];
  assert.deepEqual(getRecommendations(selected, [selected, ...candidates], 3).map((song) => song.id), ["B", "C", "Z"]);
});

test("API returns songs only, recommendations only, and validates selected IDs", async (t) => {
  const songs = await loadSongs();
  const server = createServer(songs);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const base = `http://127.0.0.1:${server.address().port}`;

  const libraryResponse = await fetch(`${base}/api/songs`);
  assert.equal(libraryResponse.status, 200);
  assert.equal((await libraryResponse.json()).length, 100);

  const response = await fetch(`${base}/api/recommendations?songId=S001`);
  const recommendations = await response.json();
  assert.equal(recommendations.length, 5);
  assert.ok(recommendations.every((song) => song.id !== "S001"));
  assert.ok(recommendations.every((song) => !("score" in song) && !("features" in song)));

  const comparisonResponse = await fetch(`${base}/api/compare?songA=S001&songB=S002`);
  const comparison = await comparisonResponse.json();
  assert.equal(comparisonResponse.status, 200);
  assert.ok(comparison.sharedFeatures.includes("language:tamil"));
  assert.ok(comparison.score > 0 && comparison.score <= 1);

  const invalidComparison = await fetch(`${base}/api/compare?songA=unknown&songB=S002`);
  assert.equal(invalidComparison.status, 400);

  const invalid = await fetch(`${base}/api/recommendations?songId=unknown`);
  assert.equal(invalid.status, 400);
});

test("player selection updates the current song and never fabricates playback", async () => {
  class FakeElement {
    constructor() { this.listeners = {}; this.attributes = {}; this.disabled = false; this.value = "0"; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    setAttribute(name, value) { this.attributes[name] = value; }
    dispatch(name) { return this.listeners[name]?.({ currentTarget: this }); }
    removeAttribute(name) { if (name === "src") this.src = ""; }
    load() {}
    pause() { this.paused = true; this.dispatch("pause"); }
    async play() { this.playCount = (this.playCount || 0) + 1; this.paused = false; this.dispatch("play"); }
  }
  const ids = ["#player-play", "#player-previous", "#player-next", "#player-progress", "#player-volume", "#player-title", "#player-artist", "#player-artwork", "#player-status", "#player-time", "#player-duration"];
  const elements = new Map(ids.map((id) => [id, new FakeElement()]));
  const previousDocument = globalThis.document;
  globalThis.document = { querySelector: (selector) => elements.get(selector) };
  try {
    const songs = [
      { id: "A", title: "First", artist: "Artist", artwork: "cover-a" },
      { id: "B", title: "Next", artist: "Artist", artwork: "cover-b" },
    ];
    const audio = new FakeElement();
    audio.paused = true;
    const { createPlayer } = await import("../js/player.js");
    const player = createPlayer({ songs, audio });
    player.selectSong(songs[0]);
    assert.equal(elements.get("#player-title").textContent, "First");
    assert.equal(elements.get("#player-status").textContent, "Demo player · preview unavailable");
    assert.equal(elements.get("#player-play").disabled, true);
    await elements.get("#player-play").dispatch("click");
    assert.equal(audio.playCount || 0, 0);
    elements.get("#player-next").dispatch("click");
    assert.equal(elements.get("#player-title").textContent, "Next");
  } finally {
    globalThis.document = previousDocument;
  }
});
