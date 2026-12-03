const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const IMAGE_FILE = new RegExp(`^${UUID}\\.(png|jpe?g|webp|svg)$`, "i");

export function isValidStoredObjectKey(path) {
  if (typeof path !== "string") return false;
  const segments = path.split("/");
  if (segments.length !== 3 || !IMAGE_FILE.test(segments[2])) return false;
  const isProjectImage = new RegExp(`^${UUID}$`, "i").test(segments[0])
    && new RegExp(`^${UUID}$`, "i").test(segments[1]);
  const isCatalogImage = ["catalog", "designs", "avatars"].includes(segments[0])
    && new RegExp(`^${UUID}$`, "i").test(segments[1]);
  return isProjectImage || isCatalogImage;
}

export function isValidPrivateProjectAssetKey(path, ownerId) {
  if (typeof path !== "string" || typeof ownerId !== "string") return false;
  const segments = path.split("/");
  return segments.length === 3
    && segments[0] === ownerId
    && new RegExp(`^${UUID}$`, "i").test(segments[1])
    && IMAGE_FILE.test(segments[2]);
}

export function containsInlineImage(value) {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsInlineImage);
  return Object.values(value).some((item) =>
    (typeof item === "string" && /^data:image\//i.test(item)) || containsInlineImage(item));
}

export function normalizeTags(tags, { maxItems = 30, maxLength = 40 } = {}) {
  const values = (Array.isArray(tags) ? tags : [tags]).flatMap((tag) => String(tag || "").split(","));
  const result = [...new Set(values.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean))];
  if (result.length > maxItems || result.some((tag) => tag.length > maxLength)) {
    throw new TypeError("Invalid tags");
  }
  return result;
}
