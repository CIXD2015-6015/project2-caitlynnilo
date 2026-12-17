export const favoriteMusicStorageKey = "discoFavoriteMusic";
export const requiredFavoriteTypes = ["recording", "artist", "release"];

export function hasCompleteFavoriteMusic(favorites) {
    return requiredFavoriteTypes.every((type) => {
        const favorite = favorites?.[type];
        return typeof favorite?.id === "string" && favorite.id.length > 0;
    });
}
