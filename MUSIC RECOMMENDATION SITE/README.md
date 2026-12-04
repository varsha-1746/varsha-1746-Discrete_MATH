# SONORA

SONORA is a responsive music discovery app with a 100-song JSON catalogue, search and mood/language/genre filters, song details, curated collections, personalized picks, favourites, playlists, and a persistent preview player.

Recommendation ranking runs only in the Node.js server. The browser requests catalogue records and final song recommendations from the API; the ranking implementation is kept in `backend/`.

The prototype is organized into three pages: **The collection** for browsing and validating song data, **How it works** for a short explanation and interactive song comparison, and **Try it** for recommendations, playlists, and the personal library. The similarity page shows shared feature labels and an accessible percentage; the math note keeps the scoring idea high-level.

The comparison API is `GET /api/compare?songA=<song-id>&songB=<song-id>`. It returns the score, shared feature labels, and total distinct feature count. Recommendation results continue to come from `GET /api/recommendations?songId=<song-id>`.

## Run

Requires Node.js 18 or newer. No third-party packages are needed.

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT` to use another port.

## Tests

```sh
npm test
```

## Artwork and audio

Editorial music artwork is loaded from Unsplash. Song preview audio is not bundled, so preview controls remain disabled and the player clearly reports when audio is unavailable rather than simulating playback.
