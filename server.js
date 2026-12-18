const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const rootDirectory = __dirname;
const port = Number(process.env.PORT) || 3000;
const youtubeApiKey = process.env.YOUTUBE_API_KEY;
const musicBrainzUserAgent = "DISCO/1.0 (https://github.com/CIXD2015-6015/project2-caitlynnilo)";
const staticDirectories = ["css", "fonts", "html", "js", "res"]
    .map((directory) => path.join(rootDirectory, directory));
const contentTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".png": "image/png",
    ".ttf": "font/ttf"
};
const supportedMusicTypes = new Set(["artist", "recording", "release"]);
const configuredBrowserOrigins = (process.env.ALLOWED_BROWSER_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
const allowedBrowserOrigins = new Set([
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    ...configuredBrowserOrigins
]);

let nextMusicBrainzRequestAt = 0;
let musicBrainzRequestQueue = Promise.resolve();
let nextYouTubeRequestAt = 0;
let youtubeRequestQueue = Promise.resolve();

function sendJson(response, statusCode, data, headers = {}) {
    response.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        ...headers
    });
    response.end(JSON.stringify(data));
}

function getCorsHeaders(request) {
    const origin = request.headers.origin;
    return allowedBrowserOrigins.has(origin)
        ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
        : {};
}

function isAllowedStaticFile(filePath) {
    return filePath === path.join(rootDirectory, "index.html")
        || staticDirectories.some((directory) => filePath.startsWith(`${directory}${path.sep}`));
}

function serveStaticFile(requestPath, response) {
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(requestPath);
    } catch (error) {
        response.writeHead(400).end("Invalid path.");
        return;
    }

    const relativePath = decodedPath === "/" ? "index.html" : decodedPath.slice(1);
    const filePath = path.resolve(rootDirectory, relativePath);

    if (!isAllowedStaticFile(filePath)) {
        response.writeHead(404).end("Not found.");
        return;
    }

    fs.readFile(filePath, (error, contents) => {
        if (error) {
            response.writeHead(error.code === "ENOENT" ? 404 : 500).end("Unable to read file.");
            return;
        }

        const contentType = contentTypes[path.extname(filePath)] || "application/octet-stream";
        response.writeHead(200, { "Content-Type": contentType });
        response.end(contents);
    });
}

function fetchMusicBrainz(url) {
    const request = musicBrainzRequestQueue.then(async () => {
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const delay = Math.max(0, nextMusicBrainzRequestAt - Date.now());
            if (delay > 0) {
                await new Promise((resolve) => setTimeout(resolve, delay));
            }
            nextMusicBrainzRequestAt = Date.now() + 1100;

            const response = await fetch(url, {
                headers: {
                    Accept: "application/json",
                    "User-Agent": musicBrainzUserAgent
                }
            });

            if (response.status !== 503 || attempt === 1) {
                return response;
            }

            const retryAfter = Number(response.headers.get("Retry-After")) * 1000;
            nextMusicBrainzRequestAt = Math.max(
                nextMusicBrainzRequestAt,
                Date.now() + (retryAfter > 0 ? retryAfter : 1100)
            );
        }

        throw new Error("MusicBrainz retry limit reached.");
    });

    musicBrainzRequestQueue = request.then(() => undefined, () => undefined);
    return request;
}

function fetchYouTube(url) {
    const request = youtubeRequestQueue.then(async () => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const delay = Math.max(0, nextYouTubeRequestAt - Date.now());
            if (delay > 0) {
                await new Promise((resolve) => setTimeout(resolve, delay));
            }
            nextYouTubeRequestAt = Date.now() + 1100;

            const response = await fetch(url);
            const data = await response.json();
            const reason = data.error?.errors?.[0]?.reason || data.error?.status || "";
            const isRateLimited = ["ratelimitexceeded", "userratelimitexceeded"]
                .includes(String(reason).toLowerCase());
            if (!isRateLimited || attempt === 2) {
                return { response, data };
            }

            const retryAfter = Number(response.headers.get("Retry-After")) * 1000;
            const backoff = 1100 * (2 ** attempt);
            nextYouTubeRequestAt = Math.max(
                nextYouTubeRequestAt,
                Date.now() + (retryAfter > 0 ? Math.min(retryAfter, 30000) : backoff)
            );
        }

        throw new Error("YouTube retry limit reached.");
    });

    youtubeRequestQueue = request.then(() => undefined, () => undefined);
    return request;
}

async function handleMusicBrainzRequest(request, url, response) {
    const [, entityType] = url.pathname.match(/^\/api\/musicbrainz\/([^/]+)$/) || [];
    const query = url.searchParams.get("query")?.trim();
    const limit = Number(url.searchParams.get("limit") || 10);
    const offset = Number(url.searchParams.get("offset") || 0);
    const corsHeaders = getCorsHeaders(request);

    if (!supportedMusicTypes.has(entityType)) {
        sendJson(response, 404, { error: "Unsupported MusicBrainz entity." }, corsHeaders);
        return;
    }
    if (!query || query.length > 100) {
        sendJson(response, 400, { error: "Search text must be between 1 and 100 characters." }, corsHeaders);
        return;
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 100
        || !Number.isInteger(offset) || offset < 0 || offset > 10000) {
        sendJson(response, 400, { error: "MusicBrainz paging options are invalid." }, corsHeaders);
        return;
    }

    const musicBrainzUrl = new URL(`https://musicbrainz.org/ws/2/${entityType}`);
    musicBrainzUrl.search = new URLSearchParams({
        query,
        limit: String(limit),
        offset: String(offset),
        fmt: "json"
    }).toString();

    try {
        const musicBrainzResponse = await fetchMusicBrainz(musicBrainzUrl);
        const responseBody = await musicBrainzResponse.text();
        if (!musicBrainzResponse.ok) {
            const rateLimitZone = musicBrainzResponse.headers.get("X-RateLimit-Zone");
            const retryAfter = musicBrainzResponse.headers.get("Retry-After");
            console.error(
                `MusicBrainz returned HTTP ${musicBrainzResponse.status}`
                + (rateLimitZone ? ` (${rateLimitZone} rate limit)` : "")
                + "."
            );

            const errorMessage = rateLimitZone === "ip"
                ? "MusicBrainz is rate-limiting this server. Please wait a moment before searching again."
                : rateLimitZone === "global"
                    ? "MusicBrainz is temporarily busy. Please try again shortly."
                    : `MusicBrainz search failed with HTTP ${musicBrainzResponse.status}. Please try again shortly.`;
            const headers = retryAfter ? { "Retry-After": retryAfter } : {};
            sendJson(response, musicBrainzResponse.status, { error: errorMessage }, {
                ...corsHeaders,
                ...headers
            });
            return;
        }

        response.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            ...corsHeaders
        });
        response.end(responseBody);
    } catch (error) {
        console.error("MusicBrainz request failed.", error);
        sendJson(response, 502, { error: "Unable to reach MusicBrainz. Please try again." }, corsHeaders);
    }
}

async function handleYouTubeSearch(request, url, response) {
    const query = url.searchParams.get("query")?.trim();
    const corsHeaders = getCorsHeaders(request);
    if (!query || query.length > 200) {
        sendJson(response, 400, { error: "YouTube search text must be between 1 and 200 characters." }, corsHeaders);
        return;
    }
    if (!youtubeApiKey) {
        sendJson(response, 503, {
            error: "YouTube previews are not configured. Set YOUTUBE_API_KEY and restart the Node server."
        }, corsHeaders);
        return;
    }

    const youtubeUrl = new URL("https://www.googleapis.com/youtube/v3/search");
    youtubeUrl.search = new URLSearchParams({
        part: "snippet",
        type: "video",
        videoEmbeddable: "true",
        maxResults: "5",
        q: query,
        key: youtubeApiKey
    }).toString();

    try {
        const { response: youtubeResponse, data } = await fetchYouTube(youtubeUrl);
        if (!youtubeResponse.ok) {
            const reason = data.error?.errors?.[0]?.reason || data.error?.status || "unknown";
            const normalizedReason = String(reason).toLowerCase();
            console.error(`YouTube API returned HTTP ${youtubeResponse.status} (${reason}).`);
            let errorMessage;
            if (["quotaexceeded", "dailylimitexceeded"].includes(normalizedReason)) {
                errorMessage = "YouTube's daily search quota has been reached. Try again tomorrow.";
            } else if (["keyinvalid", "apikeyinvalid", "invalidkey", "invalid"].includes(normalizedReason)) {
                errorMessage = "YouTube rejected the server API key. Check YOUTUBE_API_KEY and its restrictions.";
            } else if (["accessnotconfigured", "servicedisabled", "serviceusagedisabled"].includes(normalizedReason)) {
                errorMessage = "Enable YouTube Data API v3 for the Google Cloud project used by this key.";
            } else if (["ratelimitexceeded", "userratelimitexceeded"].includes(normalizedReason)) {
                errorMessage = "YouTube is still rate-limiting searches after automatic retries. Wait a minute before trying again.";
            } else if (["forbidden", "iprefererblocked", "refererblocked"].includes(normalizedReason)) {
                errorMessage = "Google blocked the backend request. Enable YouTube Data API v3 and check the key's API and application restrictions.";
            } else {
                errorMessage =
                    `YouTube API returned HTTP ${youtubeResponse.status} (${reason}). Check the backend logs and Google Cloud key configuration.`;
            }
            const retryAfter = youtubeResponse.headers.get("Retry-After");
            sendJson(response, 502, {
                error: errorMessage,
                reason,
                upstreamStatus: youtubeResponse.status
            }, {
                ...corsHeaders,
                ...(retryAfter ? { "Retry-After": retryAfter } : {})
            });
            return;
        }

        const videos = (Array.isArray(data.items) ? data.items : [])
            .filter((item) => /^[A-Za-z0-9_-]{11}$/.test(item.id?.videoId || ""))
            .map((item) => ({
                videoId: item.id.videoId,
                title: item.snippet?.title || "",
                channelTitle: item.snippet?.channelTitle || ""
            }));
        sendJson(response, 200, { videos }, corsHeaders);
    } catch (error) {
        console.error("YouTube search request failed.", error);
        sendJson(response, 502, { error: "Unable to reach YouTube. Please try again." }, corsHeaders);
    }
}

const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (request.method === "OPTIONS" && requestUrl.pathname.startsWith("/api/")) {
        response.writeHead(204, {
            ...getCorsHeaders(request),
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
        }).end();
        return;
    }

    if (request.method !== "GET") {
        response.writeHead(405, { Allow: "GET" }).end("Method not allowed.");
        return;
    }

    if (requestUrl.pathname === "/api/youtube/search") {
        handleYouTubeSearch(request, requestUrl, response);
        return;
    }

    if (requestUrl.pathname.startsWith("/api/musicbrainz/")) {
        handleMusicBrainzRequest(request, requestUrl, response);
        return;
    }

    serveStaticFile(requestUrl.pathname, response);
});

server.listen(port, () => {
    console.log(`DISCO is available at http://localhost:${port}`);
});
