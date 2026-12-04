function normalize(value) {
  return value == null ? "" : String(value).trim().toLowerCase();
}

function createFeatureSet(song) {
  const features = new Set();
  const add = (category, value) => {
    const normalized = normalize(value);
    if (normalized) features.add(`${category}:${normalized}`);
  };

  for (const category of ["language", "genre", "mood", "artist"]) {
    add(category, song?.[category]);
  }
  for (const instrument of Array.isArray(song?.instruments) ? song.instruments : []) {
    add("instrument", instrument);
  }
  for (const tag of Array.isArray(song?.tags) ? song.tags : []) {
    add("tag", tag);
  }
  return features;
}

function compareSets(setA, setB) {
  const intersection = new Set([...setA].filter((feature) => setB.has(feature)));
  const union = new Set([...setA, ...setB]);
  const score = union.size === 0 ? 0 : intersection.size / union.size;
  return { score };
}

function compareSongs(songA, songB) {
  const featuresA = createFeatureSet(songA);
  const featuresB = createFeatureSet(songB);
  const sharedFeatures = [...featuresA].filter((feature) => featuresB.has(feature)).sort();
  const totalFeatures = new Set([...featuresA, ...featuresB]).size;
  return {
    score: compareSets(featuresA, featuresB).score,
    sharedFeatures,
    totalFeatures,
  };
}

export { compareSets, compareSongs, createFeatureSet };
