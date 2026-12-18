import { auth } from "./firebase.js";
import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { favoriteMusicStorageKey } from "./profileFavorites.js";
import { discoveryStorageKey } from "./discoveryStorage.js";

const profileUsername = document.querySelector("#profileUsername");
const favoriteSong = document.querySelector("#favoriteSong");
const favoriteArtist = document.querySelector("#favoriteArtist");
const favoriteAlbum = document.querySelector("#favoriteAlbum");
const profileMessage = document.querySelector("#profileMessage");
const profilePhotoInput = document.querySelector("#profilePhotoInput");
const profilePhotoPreview = document.querySelector("#profilePhotoPreview");
const discoveryList = document.querySelector(".discoveryList");
let savedDiscoveries = [];

onAuthStateChanged(auth, (user) => {
    if (user) {
        const username = user.displayName || user.email?.split("@")[0] || "username";
        profileUsername.textContent = `@${username}`;
    }
});

try {
    const favorites = JSON.parse(localStorage.getItem(favoriteMusicStorageKey) || "{}");
    favoriteSong.textContent = favorites.recording?.name || "";
    favoriteArtist.textContent = favorites.artist?.name || "";
    favoriteAlbum.textContent = favorites.release?.name || "";
} catch (error) {
    console.error("Unable to load profile favorites.", error);
    profileMessage.textContent = "Your favorite music could not be loaded.";
}

function renderSavedDiscoveries() {
    discoveryList.replaceChildren();
    if (!savedDiscoveries.length) {
        const emptyItem = document.createElement("li");
        emptyItem.textContent = "No saved discoveries yet.";
        discoveryList.append(emptyItem);
    } else {
        for (const [index, discovery] of savedDiscoveries.entries()) {
            const item = document.createElement("li");
            const title = document.createElement("strong");
            title.textContent = discovery.title || "Untitled discovery";
            item.append(title);

            const details = [discovery.artist, discovery.year].filter(Boolean).join(" · ");
            if (details) {
                const metadata = document.createElement("span");
                metadata.textContent = details;
                item.append(metadata);
            }

            if (discovery.url) {
                const link = document.createElement("a");
                link.href = discovery.url;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.setAttribute("aria-label", `View ${discovery.title || "discovery"} on MusicBrainz`);
                item.append(link);
            }

            const removeButton = document.createElement("button");
            removeButton.className = "removeDiscoveryButton";
            removeButton.type = "button";
            removeButton.textContent = "×";
            removeButton.setAttribute(
                "aria-label",
                `Remove ${discovery.title || "discovery"} from saved discoveries`
            );
            removeButton.addEventListener("click", () => {
                const remainingDiscoveries = savedDiscoveries.filter((_, itemIndex) => itemIndex !== index);
                try {
                    localStorage.setItem(discoveryStorageKey, JSON.stringify(remainingDiscoveries));
                    savedDiscoveries = remainingDiscoveries;
                    renderSavedDiscoveries();
                    profileMessage.textContent = `Removed ${discovery.title || "discovery"} from saved discoveries.`;
                } catch (error) {
                    console.error("Unable to remove saved discovery.", error);
                    profileMessage.textContent = "This discovery could not be removed from this browser.";
                }
            });
            item.append(removeButton);
            discoveryList.append(item);
        }
    }
}

try {
    savedDiscoveries = JSON.parse(localStorage.getItem(discoveryStorageKey) || "[]");
    if (!Array.isArray(savedDiscoveries)) {
        throw new Error("Saved discoveries have an unexpected format.");
    }
    renderSavedDiscoveries();
} catch (error) {
    console.error("Unable to load saved discoveries.", error);
    profileMessage.textContent = "Your saved discoveries could not be loaded.";
}

profilePhotoInput.addEventListener("change", () => {
    const [image] = profilePhotoInput.files;
    if (!image) {
        return;
    }
    if (!image.type.startsWith("image/")) {
        profileMessage.textContent = "Choose an image file for your profile photo.";
        profilePhotoInput.value = "";
        return;
    }

    profilePhotoPreview.src = URL.createObjectURL(image);
    profilePhotoPreview.hidden = false;
    profileMessage.textContent = "Profile photo preview updated.";
});
