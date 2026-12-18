import { getApiOrigin } from "./api.js";
import { searchMusic } from "./musicBrainz.js";
import { favoriteMusicStorageKey } from "./profileFavorites.js";
import { discoveryStorageKey, discoveryTasteStorageKey } from "./discoveryStorage.js";

const roundCount = 5;
const maxYouTubeCandidatesPerRound = 8;
const maxRecordingSearchBatchesPerRound = 4;
const categories = {
    songs: { entity: "recording", label: "song" },
    artists: { entity: "artist", label: "artist" },
    albums: { entity: "release", label: "album" }
};
const instrumentTags = new Set([
    "accordion", "acoustic guitar", "bagpipes", "banjo", "bass", "bass guitar",
    "cello", "clarinet", "drums", "flute", "guitar", "harp", "keyboard",
    "keyboards", "mandolin", "oboe", "organ", "piano", "saxophone", "sitar",
    "synthesizer", "tabla", "trombone", "trumpet", "ukulele", "viola",
    "violin", "vocals"
]);

const progress = document.querySelector("#roundProgress");
const progressSegments = [...progress.querySelectorAll(".progressSegment")];
const discoveryStatus = document.querySelector("#discoveryStatus");
const roundView = document.querySelector("#roundView");
const recommendationView = document.querySelector("#recommendationView");
const refreshButton = document.querySelector("#refreshRound");
const choiceCards = [...document.querySelectorAll(".songChoice")];
const choiceButtons = [...document.querySelectorAll(".chooseSong")];
const recommendationCard = document.querySelector("#recommendationCard");
const tasteSummary = document.querySelector("#tasteSummary");
const savePrompt = document.querySelector("#savePrompt");
const saveButton = document.querySelector("#saveDiscovery");
const retryButton = document.querySelector("#retryRecommendation");
const categoryKey = new URLSearchParams(window.location.search).get("type");
const category = categories[categoryKey];

let currentPair = [];
let currentRound = 0;
let loading = false;
let recommendation = null;
let recordingPool = [];
const seenRecordingIds = new Set();
const selectedSongs = [];

function loadStoredObject(key, label) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || "{}");
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error(`${label} have an unexpected format.`);
        }
        return value;
    } catch (error) {
        console.error(`Unable to load ${label}.`, error);
        return {};
    }
}

const favoriteMusic = loadStoredObject(favoriteMusicStorageKey, "favorite music");
const previousDiscovery = loadStoredObject(discoveryTasteStorageKey, "discovery taste");
const previousTaste = previousDiscovery.taste
    && typeof previousDiscovery.taste === "object"
    && !Array.isArray(previousDiscovery.taste)
    ? previousDiscovery.taste
    : {};

function updateProgress() {
    progress.setAttribute("aria-valuenow", String(currentRound));
    for (const [index, segment] of progressSegments.entries()) {
        segment.classList.toggle("isComplete", index < currentRound);
        segment.classList.toggle("isCurrent", index === currentRound && currentRound < roundCount);
    }
}

function getArtistCredit(item) {
    return (item["artist-credit"] || [])
        .map((credit) => `${credit.name || credit.artist?.name || ""}${credit.joinphrase || ""}`)
        .join("")
        .trim();
}

function normalizeRecording(item) {
    const credits = item["artist-credit"] || [];
    const release = item.releases?.[0];
    return {
        id: item.id,
        title: item.title,
        artist: getArtistCredit(item) || "Artist unknown",
        artistId: credits.find((credit) => credit.artist?.id)?.artist.id || "",
        year: (item["first-release-date"] || "").slice(0, 4),
        release: release?.title || "",
        releaseId: release?.id || "",
        tags: Array.isArray(item.tags)
            ? item.tags.map((tag) => tag.name).filter(Boolean)
            : []
    };
}

async function findYouTubeVideo(song) {
    const exactTitle = song.title.replace(/"/g, "");
    const params = new URLSearchParams({ query: `"${exactTitle}" ${song.artist}` });

    const response = await fetch(`${getApiOrigin()}/api/youtube/search?${params}`);
    const data = await response.json();
    if (!response.ok) {
        const diagnostic = data.reason
            ? ` (YouTube error: ${data.reason}, HTTP ${data.upstreamStatus || response.status})`
            : "";
        throw new Error(`${data.error || `YouTube search failed (${response.status}).`}${diagnostic}`);
    }
    return findMatchingYouTubeVideo(data.videos, song);
}

function escapeMusicBrainzTerm(value) {
    return value.replace(/([+\-&|!(){}\[\]^"~*?:\\/])/g, "\\$1");
}

function buildRecordingSearchQuery() {
    const letter = String.fromCharCode(97 + Math.floor(Math.random() * 26));
    const queryParts = [`recording:${letter}*`];
    const favoriteTerms = [
        ["artist", favoriteMusic.artist?.name],
        ["recording", favoriteMusic.recording?.name],
        ["release", favoriteMusic.release?.name]
    ];

    for (const [field, value] of favoriteTerms) {
        if (typeof value !== "string" || !value.trim()) {
            continue;
        }
        const term = `${field}:"${escapeMusicBrainzTerm(value.trim())}"`;
        const combinedQuery = [...queryParts, term].join(" OR ");
        if (combinedQuery.length <= 100) {
            queryParts.push(term);
        }
    }

    return queryParts.join(" OR ");
}

function getRecordingPreferenceScore(item) {
    const credits = item["artist-credit"] || [];
    const artistIds = credits.map((credit) => credit.artist?.id).filter(Boolean);
    const artistNames = credits.map((credit) => credit.name || credit.artist?.name || "");
    const normalizedArtistNames = artistNames.map(normalizeYouTubeText);
    const normalizedTitle = normalizeYouTubeText(item.title || "");
    const releases = item.releases || [];
    const normalizedReleaseNames = releases.map((release) => normalizeYouTubeText(release.title || ""));
    const favoriteArtist = normalizeYouTubeText(favoriteMusic.artist?.name || "");
    let score = 0;

    if (favoriteMusic.recording?.id === item.id) {
        score += 10;
    } else if (favoriteMusic.recording?.name
        && normalizedTitle === normalizeYouTubeText(favoriteMusic.recording.name)) {
        score += 6;
    }

    if (favoriteMusic.artist?.id && artistIds.includes(favoriteMusic.artist.id)) {
        score += 5;
    } else if (favoriteArtist && normalizedArtistNames.some((name) => name.includes(favoriteArtist))) {
        score += 4;
    }

    if (favoriteMusic.release?.id && releases.some((release) => release.id === favoriteMusic.release.id)) {
        score += 5;
    } else if (favoriteMusic.release?.name
        && normalizedReleaseNames.some((name) =>
            name === normalizeYouTubeText(favoriteMusic.release.name)
        )) {
        score += 4;
    }

    const preferredTags = new Set([
        ...Object.keys(previousTaste.tags || {}),
        ...Object.keys(previousTaste.instruments || {})
    ].map(normalizeYouTubeText));
    const matchingTags = (item.tags || [])
        .filter((tag) => preferredTags.has(normalizeYouTubeText(tag.name || "")))
        .length;
    score += Math.min(matchingTags, 3);

    const preferredArtists = Object.keys(previousTaste.artists || []).map(normalizeYouTubeText);
    if (normalizedArtistNames.some((name) => preferredArtists.includes(name))) {
        score += 2;
    }

    const releaseYear = (item["first-release-date"] || "").slice(0, 4);
    if (releaseYear && Object.hasOwn(previousTaste.years || {}, releaseYear)) {
        score += 1;
    }

    return score;
}

function chooseWeightedRecording(items) {
    const weightedItems = items.map((item) => ({
        item,
        weight: 1 + Math.min(getRecordingPreferenceScore(item), 8)
    }));
    const totalWeight = weightedItems.reduce((total, entry) => total + entry.weight, 0);
    let remainingWeight = Math.random() * totalWeight;

    for (const entry of weightedItems) {
        remainingWeight -= entry.weight;
        if (remainingWeight < 0) {
            return entry.item;
        }
    }

    return weightedItems[weightedItems.length - 1]?.item || null;
}

function normalizeYouTubeText(value) {
    return value.normalize("NFKD")
        .toLocaleLowerCase()
        .replace(/\p{M}/gu, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
}

function getTextMatchScore(candidate, expected) {
    const normalizedCandidate = normalizeYouTubeText(candidate);
    const normalizedExpected = normalizeYouTubeText(expected);
    if (!normalizedCandidate || !normalizedExpected) {
        return 0;
    }
    if (normalizedCandidate.includes(normalizedExpected)) {
        return 1;
    }

    const expectedWords = [...new Set(normalizedExpected.split(/\s+/).filter((word) => word.length > 1))];
    if (!expectedWords.length) {
        return 0;
    }
    const candidateWords = new Set(normalizedCandidate.split(/\s+/));
    const matchingWords = expectedWords.filter((word) => candidateWords.has(word));
    return matchingWords.length / expectedWords.length;
}

function findMatchingYouTubeVideo(videos, song) {
    if (!Array.isArray(videos)) {
        return null;
    }

    const scoredVideos = videos.map((video) => {
        const titleScore = getTextMatchScore(video.title, song.title);
        const artistScore = song.artist === "Artist unknown"
            ? 1
            : Math.max(
                getTextMatchScore(video.title, song.artist),
                getTextMatchScore(video.channelTitle, song.artist)
            );
        return { video, titleScore, artistScore };
    }).filter(({ video, titleScore, artistScore }) =>
        /^[A-Za-z0-9_-]{11}$/.test(video.videoId || "")
        && titleScore >= 0.75
        && artistScore >= 0.5
    );

    scoredVideos.sort((left, right) =>
        right.titleScore + right.artistScore - left.titleScore - left.artistScore
    );
    return scoredVideos[0]?.video || null;
}

function setChoiceCard(card, song) {
    card.dataset.recordingId = song.id;
    card.querySelector(".songTitle").textContent = song.title;
    card.querySelector(".songArtist").textContent = song.artist;
    const details = [song.year, song.release].filter(Boolean).join(" · ");
    card.querySelector(".songDetails").textContent = details;
    const button = card.querySelector(".chooseSong");
    button.setAttribute("aria-label", `Choose ${song.title} by ${song.artist}`);
    button.disabled = false;
    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(song.youtubeVideo.videoId)}`;
    iframe.title = `YouTube preview: ${song.youtubeVideo.title} on ${song.youtubeVideo.channelTitle}`;
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    card.querySelector(".videoPreview").replaceChildren(iframe);
}

function sampleRecording(items) {
    const available = [...new Map(items
        .filter((item) =>
            item.id && item.title && item["artist-credit"]?.length && !seenRecordingIds.has(item.id)
        )
        .map((item) => [item.id, item])).values()];
    return chooseWeightedRecording(available);
}

async function getNextPair() {
    const pair = [];
    let checkedCandidates = 0;
    let searchBatches = 0;

    while (pair.length < 2 && checkedCandidates < maxYouTubeCandidatesPerRound) {
        let candidate = sampleRecording(recordingPool);
        while (!candidate && searchBatches < maxRecordingSearchBatchesPerRound) {
            const query = buildRecordingSearchQuery();
            let results;
            for (let attempt = 0; attempt < 4; attempt += 1) {
                try {
                    results = await searchMusic("recording", query, { limit: 100 });
                    break;
                } catch (error) {
                    if (error.status !== 503 || attempt === 3) {
                        throw error;
                    }
                    await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
                }
            }
            recordingPool.push(...results);
            searchBatches += 1;
            candidate = sampleRecording(recordingPool);
        }

        if (!candidate) {
            break;
        }

        seenRecordingIds.add(candidate.id);
        checkedCandidates += 1;
        discoveryStatus.textContent =
            `Checking YouTube matches for round ${currentRound + 1} of ${roundCount} (${checkedCandidates}/${maxYouTubeCandidatesPerRound})...`;
        const song = normalizeRecording(candidate);
        const youtubeVideo = await findYouTubeVideo(song);
        if (youtubeVideo) {
            pair.push({ ...song, youtubeVideo });
        }
    }

    if (pair.length !== 2) {
        throw new Error(
            `Couldn't find two songs with closely matching YouTube videos after checking ${checkedCandidates} songs. Please try this round again.`
        );
    }
    return pair;
}

async function loadRound() {
    if (loading || currentRound >= roundCount) {
        return;
    }

    loading = true;
    currentPair = [];
    discoveryStatus.textContent = `Finding two songs for round ${currentRound + 1} of ${roundCount}...`;
    refreshButton.disabled = true;
    refreshButton.textContent = "neither — show me two different songs";
    choiceCards.forEach((card) => {
        card.dataset.recordingId = "";
        card.querySelector(".videoPreview").textContent = "Loading YouTube preview...";
        card.querySelector(".songTitle").textContent = "Loading song...";
        card.querySelector(".songArtist").textContent = "";
        card.querySelector(".songDetails").textContent = "";
    });
    choiceButtons.forEach((button) => {
        button.disabled = true;
    });

    try {
        currentPair = await getNextPair();
        currentPair.forEach((song, index) => setChoiceCard(choiceCards[index], song));
        discoveryStatus.textContent = `Round ${currentRound + 1} of ${roundCount}: choose a song you like.`;
        refreshButton.disabled = false;
    } catch (error) {
        console.error("Unable to load discovery songs.", error);
        discoveryStatus.textContent = error.message || "Songs could not be loaded. Please try again.";
        choiceCards.forEach((card) => {
            card.dataset.recordingId = "";
            card.querySelector(".videoPreview").textContent = "No matching preview is ready. Try again.";
            card.querySelector(".songTitle").textContent = "Song unavailable";
            card.querySelector(".songArtist").textContent = "";
            card.querySelector(".songDetails").textContent = "";
        });
        refreshButton.textContent = "try this round again";
        refreshButton.disabled = false;
    } finally {
        loading = false;
    }
}

function getTopValues(counts) {
    return Object.entries(counts)
        .sort((left, right) => right[1] - left[1])
        .map(([value]) => value);
}

function summarizeTaste() {
    const tags = {};
    const instruments = {};
    const years = {};
    const artists = {};

    for (const song of selectedSongs) {
        for (const tag of song.tags) {
            const normalizedTag = tag.trim();
            if (!normalizedTag) {
                continue;
            }

            const counts = instrumentTags.has(normalizedTag.toLowerCase()) ? instruments : tags;
            counts[normalizedTag] = (counts[normalizedTag] || 0) + 1;
        }
        if (song.year) {
            years[song.year] = (years[song.year] || 0) + 1;
        }
        if (song.artist && song.artist !== "Artist unknown") {
            artists[song.artist] = (artists[song.artist] || 0) + 1;
        }
    }

    return { tags, instruments, years, artists };
}

function buildRecommendationQueries(taste) {
    const topTag = getTopValues(taste.tags)[0] || getTopValues(taste.instruments)[0];
    const topArtist = getTopValues(taste.artists)[0];
    const topYear = getTopValues(taste.years)[0];
    const queries = [];

    if (topTag) {
        const escapedTag = escapeMusicBrainzTerm(topTag);
        queries.push(`tag:"${escapedTag}"`);
    }
    if (topArtist) {
        const escapedArtist = escapeMusicBrainzTerm(topArtist);
        queries.push(category.entity === "artist"
            ? `"${escapedArtist}"`
            : `artist:"${escapedArtist}"`);
    }
    if (topYear && /^\d{4}$/.test(topYear) && category.entity !== "artist") {
        const yearField = category.entity === "recording" ? "firstreleasedate" : "date";
        queries.push(`${yearField}:${topYear}`);
    }
    const letter = String.fromCharCode(97 + Math.floor(Math.random() * 26));
    queries.push(`${category.entity}:${letter}*`);
    return { queries, topTag, topArtist };
}

function normalizeRecommendation(item) {
    const isArtist = category.entity === "artist";
    const artist = isArtist ? item.name : getArtistCredit(item);
    const tags = Array.isArray(item.tags) ? item.tags.map((tag) => tag.name).filter(Boolean) : [];
    const year = category.entity === "recording"
        ? (item["first-release-date"] || "").slice(0, 4)
        : (item.date || item["life-span"]?.begin || "").slice(0, 4);

    return {
        id: item.id,
        type: categoryKey,
        entity: category.entity,
        title: item.title || item.name,
        artist: artist || "",
        year,
        tags,
        url: `https://musicbrainz.org/${category.entity}/${encodeURIComponent(item.id)}`
    };
}

function getBestUnusedRecording(taste, topTag, topArtist) {
    const candidates = recordingPool.filter((item) =>
        item.id && item.title && !seenRecordingIds.has(item.id)
    );
    if (!candidates.length) {
        return null;
    }

    const topYear = getTopValues(taste.years)[0];
    const rankedCandidates = candidates.map((item) => {
        const tags = item.tags?.map((tag) => tag.name?.toLowerCase()) || [];
        const artist = getArtistCredit(item).toLowerCase();
        const year = (item["first-release-date"] || "").slice(0, 4);
        let score = 0;
        if (topTag && tags.includes(topTag.toLowerCase())) {
            score += 4;
        }
        if (topArtist && artist.includes(topArtist.toLowerCase())) {
            score += 2;
        }
        if (topYear && year === topYear) {
            score += 1;
        }
        return { item, score };
    });
    const bestScore = Math.max(...rankedCandidates.map(({ score }) => score));
    const bestMatches = rankedCandidates.filter(({ score }) => score === bestScore);
    const { item } = bestMatches[Math.floor(Math.random() * bestMatches.length)];
    return normalizeRecommendation(item);
}

async function findRecommendation(taste) {
    const { queries, topTag, topArtist } = buildRecommendationQueries(taste);
    if (category.entity === "recording") {
        const recommendationFromPool = getBestUnusedRecording(taste, topTag, topArtist);
        if (recommendationFromPool) {
            return recommendationFromPool;
        }
    }

    for (const query of queries) {
        const results = await searchMusic(category.entity, query, { limit: 50 });
        const candidates = results.filter((item) => item.id && (item.title || item.name));
        if (candidates.length) {
            const matchingTag = topTag && candidates.find((item) =>
                item.tags?.some((tag) => tag.name?.toLowerCase() === topTag.toLowerCase())
            );
            const matchingArtist = topArtist && candidates.find((item) =>
                getArtistCredit(item).toLowerCase().includes(topArtist.toLowerCase())
                || item.name?.toLowerCase() === topArtist.toLowerCase()
            );
            return normalizeRecommendation(matchingTag || matchingArtist || candidates[0]);
        }
    }

    throw new Error("MusicBrainz could not find a matching recommendation.");
}

function createTasteSummary(taste) {
    const preferences = [
        ...getTopValues(taste.tags).slice(0, 2),
        ...getTopValues(taste.instruments).slice(0, 1),
        ...getTopValues(taste.years).slice(0, 1),
        ...getTopValues(taste.artists).slice(0, 1)
    ];

    if (!preferences.length) {
        return "Your five choices are ready. MusicBrainz returned no tags or release years for them.";
    }
    return `Based on your choices: ${preferences.join(" · ")}`;
}

function showRecommendation() {
    currentPair = [];
    roundView.hidden = true;
    recommendationView.hidden = false;
    discoveryStatus.textContent = "Finding a recommendation from your five choices...";
    tasteSummary.textContent = "";
    recommendationCard.replaceChildren();
    saveButton.disabled = true;
    saveButton.hidden = true;
    retryButton.hidden = false;

    const taste = summarizeTaste();
    try {
        localStorage.setItem(discoveryTasteStorageKey, JSON.stringify({
            category: categoryKey,
            selectedSongs,
            taste
        }));
    } catch (error) {
        console.error("Unable to save discovery taste.", error);
    }

    loadRecommendation(taste);
}

async function loadRecommendation(taste = summarizeTaste()) {
    retryButton.disabled = true;
    discoveryStatus.textContent = "Finding a recommendation from your five choices...";

    try {
        recommendation = await findRecommendation(taste);
        const title = document.createElement("h2");
        title.textContent = recommendation.title;
        recommendationCard.append(title);
        if (recommendation.artist) {
            const artist = document.createElement("p");
            artist.textContent = recommendation.artist;
            recommendationCard.append(artist);
        }
        const details = [recommendation.year, recommendation.tags.slice(0, 3).join(", ")]
            .filter(Boolean)
            .join(" · ");
        if (details) {
            const metadata = document.createElement("p");
            metadata.textContent = details;
            recommendationCard.append(metadata);
        }

        const musicBrainzLink = document.createElement("a");
        musicBrainzLink.href = recommendation.url;
        musicBrainzLink.target = "_blank";
        musicBrainzLink.rel = "noopener noreferrer";
        musicBrainzLink.textContent = "View on MusicBrainz";
        recommendationCard.append(musicBrainzLink);
        tasteSummary.textContent = createTasteSummary(taste);
        savePrompt.textContent = `Would you like to save this ${category.label} to your saved discoveries?`;
        saveButton.hidden = false;
        saveButton.disabled = false;
        retryButton.hidden = true;
        discoveryStatus.textContent = "Your recommendation is ready.";
    } catch (error) {
        console.error("Unable to find a music recommendation.", error);
        discoveryStatus.textContent = error.message || "A recommendation could not be loaded.";
        tasteSummary.textContent = createTasteSummary(taste);
        retryButton.hidden = false;
    } finally {
        retryButton.disabled = false;
    }
}

function saveRecommendation() {
    if (!recommendation) {
        return;
    }

    try {
        const saved = JSON.parse(localStorage.getItem(discoveryStorageKey) || "[]");
        if (!Array.isArray(saved)) {
            throw new Error("Saved discoveries have an unexpected format.");
        }
        if (!saved.some((item) => item.id === recommendation.id && item.type === recommendation.type)) {
            saved.unshift({ ...recommendation, savedAt: new Date().toISOString() });
            localStorage.setItem(discoveryStorageKey, JSON.stringify(saved));
        }
        discoveryStatus.textContent = `Saved ${recommendation.title} to your profile.`;
        savePrompt.textContent = "Saved to your DISCOveries!";
        saveButton.disabled = true;
    } catch (error) {
        console.error("Unable to save this discovery.", error);
        discoveryStatus.textContent = "This discovery could not be saved in this browser.";
    }
}

function handleChoice(button) {
    if (!currentPair.length || loading || currentRound >= roundCount) {
        return;
    }

    const chosenSong = currentPair[Number(button.dataset.choice)];
    selectedSongs.push(chosenSong);
    currentRound += 1;
    updateProgress();

    if (currentRound === roundCount) {
        showRecommendation();
        return;
    }
    loadRound();
}

if (!category) {
    roundView.hidden = true;
    progress.hidden = true;
    discoveryStatus.textContent = "Choose songs, artists, or albums from the home page to start a discovery.";
} else {
    choiceButtons.forEach((button) => button.addEventListener("click", () => handleChoice(button)));
    refreshButton.addEventListener("click", () => {
        loadRound();
    });
    retryButton.addEventListener("click", () => loadRecommendation());
    saveButton.addEventListener("click", saveRecommendation);
    updateProgress();
    loadRound();
}
