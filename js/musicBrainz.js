const supportedMusicTypes = new Set(["artist", "recording", "release"]);
const minimumRequestInterval = 1100;

let nextRequestAt = 0;
let requestQueue = Promise.resolve();

function getApiOrigin() {
    const isLiveServer = window.location.port === "5500"
        && ["localhost", "127.0.0.1"].includes(window.location.hostname);
    return isLiveServer
        ? `${window.location.protocol}//${window.location.hostname}:3000`
        : window.location.origin;
}

function fetchMusicBrainz(url) {
    const request = requestQueue.then(async () => {
        const delay = Math.max(0, nextRequestAt - Date.now());
        if (delay > 0) {
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
        nextRequestAt = Date.now() + minimumRequestInterval;
        return fetch(url);
    });

    requestQueue = request.then(() => undefined, () => undefined);
    return request;
}

export async function searchMusic(type, query) {
    const searchText = query.trim();
    if (!supportedMusicTypes.has(type) || searchText.length < 2) {
        throw new Error("Choose a supported music type and enter at least two characters.");
    }

    const params = new URLSearchParams({ query: searchText });
    const url = new URL(`/api/musicbrainz/${type}?${params}`, getApiOrigin());
    const response = await fetchMusicBrainz(url);
    const data = await response.json();

    if (!response.ok) {
        const error = new Error(data.error || `MusicBrainz search failed (${response.status}).`);
        error.status = response.status;
        throw error;
    }

    const results = data[`${type}s`];
    if (!Array.isArray(results)) {
        throw new Error("MusicBrainz returned an unexpected search response.");
    }

    return results;
}
