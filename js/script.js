import { auth } from "./firebase.js";
import { saveRememberLoginPreference } from "./authPreferences.js";
import {
    favoriteMusicStorageKey,
    hasCompleteFavoriteMusic
} from "./profileFavorites.js";
import {
    browserLocalPersistence,
    browserSessionPersistence,
    createUserWithEmailAndPassword,
    onAuthStateChanged,
    setPersistence,
    signInWithEmailAndPassword,
    signOut,
    updateProfile
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

const loginForm = document.querySelector("#loginForm");
const createAccountForm = document.querySelector("#createAccountForm");
const authForm = loginForm || createAccountForm;
const signedInView = document.querySelector("#signedInView");
const signedInEmail = document.querySelector("#signedInEmail");
const authMessage = document.querySelector("#authMessage");
const signOutButton = document.querySelector("#signOutButton");

function getErrorMessage(error, action) {
    const messages = {
        "auth/email-already-in-use": "An account already exists for this email. Try logging in instead.",
        "auth/invalid-email": "Enter a valid email address.",
        "auth/invalid-credential": "The email or password is incorrect.",
        "auth/user-not-found": "The email or password is incorrect.",
        "auth/wrong-password": "The email or password is incorrect.",
        "auth/weak-password": "Choose a stronger password with at least 6 characters.",
        "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
        "auth/network-request-failed": "Unable to connect. Check your internet connection and try again.",
        "auth/configuration-not-found": "Firebase Authentication is not configured for this project. In Firebase Console, open Authentication and complete setup, then enable Email/Password under Sign-in method.",
        "auth/operation-not-allowed": "Email and password sign-in is not enabled for this Firebase project."
    };

    if (error?.code && messages[error.code]) {
        return messages[error.code];
    }

    return `Unable to ${action} (${error?.code || "unknown error"}). Please try again.`;
}

function showError(error, action) {
    authMessage.textContent = getErrorMessage(error, action);
}

function shouldOpenHomePage() {
    try {
        const favorites = JSON.parse(localStorage.getItem(favoriteMusicStorageKey) || "{}");
        return hasCompleteFavoriteMusic(favorites);
    } catch (error) {
        console.error("Unable to check saved profile favorites.", error);
        return false;
    }
}

function redirectToAuthenticatedPage() {
    const destination = shouldOpenHomePage()
        ? "../html/homePage.html"
        : "../html/customizeProfile.html";
    window.location.replace(new URL(destination, import.meta.url).href);
}

onAuthStateChanged(auth, (user) => {
    if (user && createAccountForm) {
        redirectToAuthenticatedPage();
        return;
    }

    if (authForm) {
        authForm.hidden = false;
    }
    if (signedInView) {
        signedInView.hidden = !user;
    }

    if (user && signedInEmail) {
        signedInEmail.textContent = user.displayName || user.email;
    }
});

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitButton = loginForm.querySelector('button[type="submit"]');
        const { email, password, rememberLogin } = loginForm.elements;
        const action = "sign in";

        submitButton.disabled = true;
        authMessage.textContent = "Signing in...";

        try {
            const shouldRememberLogin = rememberLogin.checked;
            const persistence = shouldRememberLogin ? browserLocalPersistence : browserSessionPersistence;
            await setPersistence(auth, persistence);
            if (!saveRememberLoginPreference(shouldRememberLogin)) {
                authMessage.textContent = "Your remember login choice could not be saved. Check browser storage and try again.";
                return;
            }
            await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
            authMessage.textContent = "You are signed in.";
            redirectToAuthenticatedPage();
        } catch (error) {
            showError(error, action);
        } finally {
            submitButton.disabled = false;
        }
    });
}

if (createAccountForm) {
    createAccountForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitButton = createAccountForm.querySelector('button[type="submit"]');
        const { username, email, password, confirmPassword } = createAccountForm.elements;

        if (password.value !== confirmPassword.value) {
            authMessage.textContent = "Passwords do not match.";
            confirmPassword.focus();
            return;
        }

        submitButton.disabled = true;
        authMessage.textContent = "Creating your account...";

        try {
            await setPersistence(auth, browserSessionPersistence);
            if (!saveRememberLoginPreference(false)) {
                authMessage.textContent = "Your remember login choice could not be saved. Check browser storage and try again.";
                return;
            }
            const credential = await createUserWithEmailAndPassword(auth, email.value.trim(), password.value);
            await updateProfile(credential.user, { displayName: username.value.trim() });
            authMessage.textContent = "Your account has been created.";
        } catch (error) {
            showError(error, "create your account");
        } finally {
            submitButton.disabled = false;
        }
    });
}

if (signOutButton) {
    signOutButton.addEventListener("click", async () => {
        signOutButton.disabled = true;
        authMessage.textContent = "Signing out...";

        try {
            await signOut(auth);
            authMessage.textContent = saveRememberLoginPreference(false)
                ? "You have been signed out."
                : "You have been signed out, but your remember login preference could not be cleared.";
        } catch (error) {
            showError(error, "sign out");
        } finally {
            signOutButton.disabled = false;
        }
    });
}