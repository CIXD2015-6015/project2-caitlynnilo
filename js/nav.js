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
