import { getApiOrigin } from "./api.js";

const supportedMusicTypes = new Set(["artist", "recording", "release"]);
const minimumRequestInterval = 1100;

let nextRequestAt = 0;
let requestQueue = Promise.resolve();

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

export async function searchMusic(type, query, { limit = 10, offset = 0 } = {}) {
    const searchText = query.trim();
    if (!supportedMusicTypes.has(type) || searchText.length < 2) {
        throw new Error("Choose a supported music type and enter at least two characters.");
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 100
        || !Number.isInteger(offset) || offset < 0 || offset > 10000) {
        throw new Error("Music search paging options are invalid.");
    }

    const params = new URLSearchParams({
        query: searchText,
        limit: String(limit),
        offset: String(offset)
    });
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
