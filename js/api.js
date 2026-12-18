import { deployedApiOrigin } from "./deploymentConfig.js";

export function getApiOrigin() {
    const isLiveServer = window.location.port === "5500"
        && ["localhost", "127.0.0.1"].includes(window.location.hostname);
    return isLiveServer
        ? `${window.location.protocol}//${window.location.hostname}:3000`
        : deployedApiOrigin || window.location.origin;
}
