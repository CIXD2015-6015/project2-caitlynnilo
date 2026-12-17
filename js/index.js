const ambientOrbs = document.querySelectorAll(".splashOrb");
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

if (!prefersReducedMotion.matches && ambientOrbs.length > 0) {
    let pointerPosition = null;
    let animationFrame = 0;

    window.addEventListener("pointermove", (event) => {
        if (event.pointerType === "touch") {
            return;
        }

        pointerPosition = { x: event.clientX, y: event.clientY };
        if (animationFrame) {
            return;
        }

        animationFrame = window.requestAnimationFrame(() => {
            animationFrame = 0;
            const normalizedX = (pointerPosition.x / window.innerWidth - 0.5) * 2;
            const normalizedY = (pointerPosition.y / window.innerHeight - 0.5) * 2;

            for (const orb of ambientOrbs) {
                const depth = Number(orb.dataset.depth) || 0;
                orb.style.setProperty("--pointer-x", `${(-normalizedX * 28 * depth).toFixed(1)}px`);
                orb.style.setProperty("--pointer-y", `${(-normalizedY * 28 * depth).toFixed(1)}px`);
            }
        });
    });
}
