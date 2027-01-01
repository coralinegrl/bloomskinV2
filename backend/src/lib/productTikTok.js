const MAX_URL_LENGTH = 500;
const UINT64_MAX = 18446744073709551615n;
const UNSAFE_CHARACTERS = /[\s%\\\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>"'`]/u;

function invalid() {
  throw Object.assign(new Error('Usa un enlace HTTPS de www.tiktok.com con formato /@usuario/video/id, sin puertos ni escapes.'), {
    code: 'INVALID_TIKTOK', status: 400,
  });
}

function sanitizeTikTokUrl(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH || UNSAFE_CHARACTERS.test(value)) invalid();

  // Validate raw authority and path first: URL would normalize dotpaths and :443 away.
  const authority = /^https:\/\/www\.tiktok\.com(?=\/)/i.exec(value);
  if (!authority) invalid();
  const match = /^\/@([A-Za-z0-9._]{1,24})\/video\/([1-9][0-9]{14,19})(?:\?[^#]*)?(?:#.*)?$/.exec(value.slice(authority[0].length));
  if (!match || BigInt(match[2]) > UINT64_MAX) invalid();

  let url;
  try { url = new URL(value); } catch { invalid(); }
  const pathname = `/@${match[1]}/video/${match[2]}`;
  if (url.protocol !== 'https:' || url.hostname !== 'www.tiktok.com' || url.port ||
      url.username || url.password || url.pathname !== pathname) invalid();
  return `https://www.tiktok.com${pathname}`;
}

function hydrateTikTokUrl(value) {
  try { return sanitizeTikTokUrl(value); } catch { return null; }
}

module.exports = { sanitizeTikTokUrl, hydrateTikTokUrl };
