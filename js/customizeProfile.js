import { searchMusic } from "./musicBrainz.js";
import {
    favoriteMusicStorageKey,
    hasCompleteFavoriteMusic,
    requiredFavoriteTypes
} from "./profileFavorites.js";

const profileForm = document.querySelector("#customizeProfileForm");
const searchMessage = document.querySelector("#searchMessage");
const favoriteTypeLabels = {
    recording: "song",
    artist: "artist",
    release: "album"
};
const searchDelays = new WeakMap();
const requestIds = new WeakMap();

let favorites = loadFavorites();

function loadFavorites() {
    try {
        const savedFavorites = JSON.parse(localStorage.getItem(favoriteMusicStorageKey) || "{}");
        return savedFavorites && typeof savedFavorites === "object" && !Array.isArray(savedFavorites)
            ? savedFavorites
            : {};
    } catch (error) {
        console.error("Unable to load saved music.", error);
        searchMessage.textContent = "Saved favorites could not be loaded.";
        return {};
    }
}

function saveFavorites() {
    try {
        localStorage.setItem(favoriteMusicStorageKey, JSON.stringify(favorites));
        return true;
    } catch (error) {
        console.error("Unable to save favorite music.", error);
        searchMessage.textContent = "Your favorites could not be saved in this browser.";
        return false;
    }
}

function getArtistCredit(item) {
    return (item["artist-credit"] || [])
        .map((credit) => `${credit.name || credit.artist?.name || ""}${credit.joinphrase || ""}`)
        .join("")
        .trim();
}

function getDescription(type, item) {
    if (type === "artist") {
        return [item.type, item.country].filter(Boolean).join(" · ");
    }

    const date = type === "release" ? item.date : item["first-release-date"];
    return [getArtistCredit(item), date].filter(Boolean).join(" · ");
}

function renderSuggestions(field, entries) {
    const list = field.querySelector(".suggestions");
    const input = field.querySelector("input");
    list.replaceChildren();

    for (const entry of entries) {
        const option = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("role", "option");

        const title = document.createElement("strong");
        title.textContent = entry.name;
        button.append(title);
        if (entry.description) {
            const details = document.createElement("span");
            details.textContent = entry.description;
            button.append(details);
        }

        button.addEventListener("click", () => {
            input.value = entry.name;
            favorites[field.dataset.entity] = entry;
            list.hidden = true;
            input.setAttribute("aria-expanded", "false");
            if (saveFavorites()) {
                searchMessage.textContent = `Selected ${entry.name}.`;
            }
        });

        option.append(button);
        list.append(option);
    }

    list.hidden = entries.length === 0;
    input.setAttribute("aria-expanded", String(entries.length > 0));
}

async function updateSuggestions(field, query, requestId) {
    const type = field.dataset.entity;
    const list = field.querySelector(".suggestions");

    try {
        const items = await searchMusic(type, query);
        if (requestIds.get(field) !== requestId || field.querySelector("input").value.trim() !== query) {
            return;
        }

        const entries = items
            .filter((item) => item.id && (type === "artist" ? item.name : item.title))
            .map((item) => ({
                id: item.id,
                type,
                name: type === "artist" ? item.name : item.title,
                description: getDescription(type, item)
            }));

        renderSuggestions(field, entries);
        searchMessage.textContent = entries.length
            ? `Choose your favorite ${favoriteTypeLabels[type]} from the results.`
            : "No results found. Try another search.";
    } catch (error) {
        if (requestIds.get(field) !== requestId) {
            return;
        }

        console.error("MusicBrainz search failed.", error);
        list.hidden = true;
        field.querySelector("input").setAttribute("aria-expanded", "false");
        searchMessage.textContent = error.status === 503
            ? error.message
            : "Music search is unavailable right now. Please try again.";
    }
}

for (const field of profileForm.querySelectorAll(".favoriteField")) {
    const input = field.querySelector("input");
    const type = field.dataset.entity;
    const savedFavorite = favorites[type];

    if (savedFavorite) {
        input.value = savedFavorite.name;
    }

    input.addEventListener("input", () => {
        if (favorites[type] && input.value.trim() !== favorites[type].name) {
            delete favorites[type];
            saveFavorites();
        }

        const previousDelay = searchDelays.get(field);
        if (previousDelay) {
            clearTimeout(previousDelay);
        }

        const list = field.querySelector(".suggestions");
        list.hidden = true;
        input.setAttribute("aria-expanded", "false");

        const query = input.value.trim();
        if (query.length < 2) {
            return;
        }

        const requestId = (requestIds.get(field) || 0) + 1;
        requestIds.set(field, requestId);
        searchMessage.textContent = "Searching MusicBrainz...";
        searchDelays.set(field, setTimeout(() => {
            updateSuggestions(field, query, requestId);
        }, 900));
    });

    input.addEventListener("focus", () => {
        if (input.value.trim().length >= 2 && !favorites[type]) {
            input.dispatchEvent(new Event("input"));
        }
    });
}

profileForm.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!hasCompleteFavoriteMusic(favorites)) {
        const missingType = requiredFavoriteTypes.find((type) => !favorites[type]?.id);
        searchMessage.textContent = `Choose a favorite ${favoriteTypeLabels[missingType]} from the search results.`;
        profileForm.querySelector(`[data-entity="${missingType}"] input`).focus();
        return;
    }

    if (saveFavorites()) {
        window.location.replace("./homePage.html");
    }
});
