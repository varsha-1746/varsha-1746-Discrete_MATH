function createPlayer({ songs, audio, onTrackChange, onPlaybackChange }) {
  let currentIndex = -1;
  const playButton = document.querySelector("#player-play");
  const previousButton = document.querySelector("#player-previous");
  const nextButton = document.querySelector("#player-next");
  const progress = document.querySelector("#player-progress");
  const volume = document.querySelector("#player-volume");

  function showUnavailable() {
    document.querySelector("#player-status").textContent = "Demo player · preview unavailable";
    playButton.disabled = true;
    playButton.setAttribute("aria-label", "Audio preview unavailable");
    progress.disabled = true;
  }

  function selectSong(song) {
    if (!song) return;
    currentIndex = songs.findIndex((entry) => entry.id === song.id);
    document.querySelector("#player-title").textContent = song.title;
    document.querySelector("#player-artist").textContent = song.artist;
    document.querySelector("#player-artwork").src = song.artwork;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();

    if (song.audioPreview) {
      audio.src = song.audioPreview;
      playButton.disabled = false;
      progress.disabled = false;
      volume.disabled = false;
      playButton.setAttribute("aria-label", "Play preview");
      document.querySelector("#player-status").textContent = "Preview";
    } else {
      showUnavailable();
      volume.disabled = true;
    }
    progress.value = "0";
    document.querySelector("#player-time").textContent = "—:—";
    document.querySelector("#player-duration").textContent = "—:—";
    onTrackChange?.(song);
  }

  function step(direction) {
    if (!songs.length) return;
    const nextIndex = currentIndex < 0
      ? 0
      : (currentIndex + direction + songs.length) % songs.length;
    selectSong(songs[nextIndex]);
  }

  playButton.addEventListener("click", async () => {
    if (!audio.src) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        document.querySelector("#player-status").textContent = "Preview playback unavailable";
      }
    } else {
      audio.pause();
    }
  });
  previousButton.addEventListener("click", () => step(-1));
  nextButton.addEventListener("click", () => step(1));
  volume.addEventListener("input", () => { audio.volume = Number(volume.value); });
  progress.addEventListener("input", () => {
    if (Number.isFinite(audio.duration)) {
      audio.currentTime = (Number(progress.value) / 100) * audio.duration;
    }
  });
  audio.addEventListener("timeupdate", () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      progress.value = String((audio.currentTime / audio.duration) * 100);
      document.querySelector("#player-time").textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
    }
  });
  audio.addEventListener("play", () => {
    playButton.textContent = "Ⅱ";
    playButton.setAttribute("aria-label", "Pause preview");
    document.querySelector("#player-status").textContent = "Playing preview";
    onPlaybackChange?.(true);
  });
  audio.addEventListener("pause", () => {
    playButton.textContent = "▶";
    if (audio.src) document.querySelector("#player-status").textContent = "Preview paused";
    onPlaybackChange?.(false);
  });
  audio.addEventListener("ended", () => step(1));

  return { selectSong };
}

function formatTime(seconds) {
  const safe = Math.floor(seconds || 0);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

export { createPlayer };
