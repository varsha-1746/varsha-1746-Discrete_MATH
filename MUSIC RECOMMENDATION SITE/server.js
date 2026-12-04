import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getRecommendations } from "./backend/recommendations.js";
import { compareSongs } from "./backend/similarity.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ARTWORK = [
  "photo-1511379938547-c1f69419868d",
  "photo-1516280440614-37939bbacd81",
  "photo-1519608487953-e999c86e7455",
  "photo-1470225620780-dba8ba36b745",
  "photo-1493225457124-a3eb161ffa5f",
  "photo-1506157786151-b8491531f063",
  "photo-1514525253161-7a46d19cd819",
  "photo-1519608487953-e999c86e7455",
];
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

async function loadSongs() {
  const songs = JSON.parse(await readFile(path.join(ROOT, "data", "songs.json"), "utf8"));
  if (!Array.isArray(songs)) throw new TypeError("The song dataset must be an array.");
  const ids = new Set();

  for (const [index, song] of songs.entries()) {
    if (!song || typeof song !== "object" || !String(song.id || "").trim()) {
      throw new TypeError("Every song must have a unique, non-empty ID.");
    }
    if (ids.has(song.id)) throw new Error(`Duplicate song ID: ${song.id}`);
    ids.add(song.id);
    for (const field of ["title", "artist", "language", "genre", "mood"]) {
      if (typeof song[field] !== "string" || !song[field].trim()) {
        throw new TypeError(`Song ${song.id} is missing ${field}.`);
      }
    }
    song.instruments = Array.isArray(song.instruments) ? song.instruments : [];
    song.tags = Array.isArray(song.tags) ? song.tags : [];
    song.artwork ||= `https://images.unsplash.com/${ARTWORK[index % ARTWORK.length]}?auto=format&fit=crop&w=900&q=85`;
  }
  return songs;
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(value));
}

function createRequestHandler(songs) {
  return async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }

    if (url.pathname === "/api/songs") {
      sendJson(response, 200, songs);
      return;
    }
    if (url.pathname === "/api/compare") {
      const songA = songs.find((song) => song.id === url.searchParams.get("songA"));
      const songB = songs.find((song) => song.id === url.searchParams.get("songB"));
      if (!songA || !songB) {
        sendJson(response, 400, { error: "Choose two valid songs to compare." });
        return;
      }
      sendJson(response, 200, compareSongs(songA, songB));
      return;
    }
    if (url.pathname === "/api/recommendations") {
      const selectedSong = songs.find((song) => song.id === url.searchParams.get("songId"));
      if (!selectedSong) {
        sendJson(response, 400, { error: "Choose a valid song to get recommendations." });
        return;
      }
      sendJson(response, 200, getRecommendations(selectedSong, songs));
      return;
    }

    let relativePath;
    try {
      relativePath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    } catch {
      sendJson(response, 400, { error: "Invalid request path." });
      return;
    }
    const filePath = path.resolve(ROOT, `.${relativePath}`);
    if (
      !filePath.startsWith(`${ROOT}${path.sep}`)
      || filePath.startsWith(path.join(ROOT, "backend") + path.sep)
      || filePath.startsWith(path.join(ROOT, "tests") + path.sep)
      || filePath === path.join(ROOT, "server.js")
      || filePath === path.join(ROOT, "package.json")
      || filePath === path.join(ROOT, "README.md")
    ) {
      sendJson(response, 404, { error: "Not found." });
      return;
    }
    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) {
        sendJson(response, 404, { error: "Not found." });
        return;
      }
      response.writeHead(200, {
        "Cache-Control": "no-cache",
        "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      });
      createReadStream(filePath).pipe(response);
    } catch {
      sendJson(response, 404, { error: "Not found." });
    }
  };
}

function createServer(songs) {
  return createHttpServer(createRequestHandler(songs));
}

async function handler(request, response) {
  try {
    const songs = await loadSongs();
    return await createRequestHandler(songs)(request, response);
  } catch (error) {
    console.error("Could not handle SONORA request:", error);
    if (!response.headersSent) {
      sendJson(response, 500, { error: "Could not handle request." });
    } else {
      response.destroy(error);
    }
  }
}

async function start() {
  const songs = await loadSongs();
  const server = createServer(songs);
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, "0.0.0.0", () => {
    console.log(`SONORA is ready at http://localhost:${port}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch((error) => {
    console.error("Could not start SONORA:", error);
    process.exitCode = 1;
  });
}

export { createServer, loadSongs };
export default handler;
