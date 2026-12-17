const rememberLoginKey = "discoRememberLogin";

export function saveRememberLoginPreference(rememberLogin) {
    try {
        localStorage.setItem(rememberLoginKey, String(rememberLogin));
        return true;
    } catch (error) {
        console.error("Unable to save the remember login preference.", error);
        return false;
    }
}

export function isRememberLoginSelected() {
    try {
        return localStorage.getItem(rememberLoginKey) === "true";
    } catch (error) {
        console.error("Unable to read the remember login preference.", error);
        return false;
    }
}
