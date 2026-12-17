import { isRememberLoginSelected } from "./authPreferences.js";

const navContainer = document.querySelector("#siteNav");

async function loadNavigation() {
    try {
        const navUrl = new URL("../html/nav.html", import.meta.url);
        const response = await fetch(navUrl);
        if (!response.ok) {
            throw new Error(`Navigation request failed (${response.status}).`);
        }

        const navDocument = new DOMParser().parseFromString(await response.text(), "text/html");
        const navigation = navDocument.querySelector(".siteNav");
        if (!navigation) {
            throw new Error("Navigation markup was not found.");
        }

        navContainer.replaceChildren(navigation);
        const logoLink = navContainer.querySelector(".siteNavLogo");
        logoLink.addEventListener("click", async (event) => {
            if (isRememberLoginSelected()) {
                return;
            }

            event.preventDefault();
            try {
                const [{ auth }, { signOut }] = await Promise.all([
                    import("./firebase.js"),
                    import("https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js")
                ]);
                await auth.authStateReady();
                if (auth.currentUser) {
                    await signOut(auth);
                }

                window.location.assign(logoLink.href);
            } catch (error) {
                console.error("Unable to sign out before returning to the DISCO home page.", error);
                window.alert("Unable to sign out. Please try again.");
            }
        });

        const currentPage = window.location.pathname.split("/").pop();
        for (const link of navContainer.querySelectorAll("a[href]")) {
            const linkPage = new URL(link.getAttribute("href"), navUrl).pathname.split("/").pop();
            if (linkPage === currentPage) {
                link.setAttribute("aria-current", "page");
            }
        }
    } catch (error) {
        console.error("Unable to load site navigation.", error);
        navContainer.textContent = "Navigation could not be loaded.";
    }
}

if (navContainer) {
    loadNavigation();
}
