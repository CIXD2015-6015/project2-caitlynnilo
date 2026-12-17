import { auth } from "./firebase.js";
import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { favoriteMusicStorageKey } from "./profileFavorites.js";

const profileUsername = document.querySelector("#profileUsername");
const favoriteSong = document.querySelector("#favoriteSong");
const favoriteArtist = document.querySelector("#favoriteArtist");
const favoriteAlbum = document.querySelector("#favoriteAlbum");
const profileMessage = document.querySelector("#profileMessage");
const profilePhotoInput = document.querySelector("#profilePhotoInput");
const profilePhotoPreview = document.querySelector("#profilePhotoPreview");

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
