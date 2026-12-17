const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const rootDirectory = __dirname;
const port = Number(process.env.PORT) || 3000;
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
const allowedBrowserOrigins = new Set([
    "http://localhost:5500",
    "http://127.0.0.1:5500"
]);

let nextMusicBrainzRequestAt = 0;
let musicBrainzRequestQueue = Promise.resolve();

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

async function handleMusicBrainzRequest(request, url, response) {
    const [, entityType] = url.pathname.match(/^\/api\/musicbrainz\/([^/]+)$/) || [];
    const query = url.searchParams.get("query")?.trim();
    const corsHeaders = getCorsHeaders(request);

    if (!supportedMusicTypes.has(entityType)) {
        sendJson(response, 404, { error: "Unsupported MusicBrainz entity." }, corsHeaders);
        return;
    }
    if (!query || query.length > 100) {
        sendJson(response, 400, { error: "Search text must be between 1 and 100 characters." }, corsHeaders);
        return;
    }

    const musicBrainzUrl = new URL(`https://musicbrainz.org/ws/2/${entityType}`);
    musicBrainzUrl.search = new URLSearchParams({
        query,
        limit: "10",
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
                    : "MusicBrainz could not complete the search. Please try again shortly.";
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

const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (request.method === "OPTIONS" && requestUrl.pathname.startsWith("/api/musicbrainz/")) {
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

    if (requestUrl.pathname.startsWith("/api/musicbrainz/")) {
        handleMusicBrainzRequest(request, requestUrl, response);
        return;
    }

    serveStaticFile(requestUrl.pathname, response);
});

server.listen(port, () => {
    console.log(`DISCO is available at http://localhost:${port}`);
});
