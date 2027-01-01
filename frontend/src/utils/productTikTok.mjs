const UINT64_MAX = 18446744073709551615n
const UNSAFE_CHARACTERS = /[\s%\\\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>"'`]/u

export const TIKTOK_URL_ERROR = 'Usa una URL completa como https://www.tiktok.com/@usuario/video/ID, sin puertos ni escapes.'

export function sanitizeTikTokUrl(value) {
  if (value === undefined || value === null || value === '') return null
  const invalid = () => { throw new TypeError(TIKTOK_URL_ERROR) }
  if (typeof value !== 'string' || value.length > 500 || UNSAFE_CHARACTERS.test(value)) invalid()

  // Check raw input before URL can normalize dot segments, escapes or the default port.
  const authority = /^https:\/\/www\.tiktok\.com(?=\/)/i.exec(value)
  if (!authority) invalid()
  const match = /^\/@([A-Za-z0-9._]{1,24})\/video\/([1-9][0-9]{14,19})(?:\?[^#]*)?(?:#.*)?$/.exec(value.slice(authority[0].length))
  if (!match || BigInt(match[2]) > UINT64_MAX) invalid()
  let url
  try { url = new URL(value) } catch { invalid() }
  const path = `/@${match[1]}/video/${match[2]}`
  if (url.protocol !== 'https:' || url.hostname !== 'www.tiktok.com' || url.port || url.username || url.password || url.pathname !== path) invalid()
  return `https://www.tiktok.com${path}`
}

export function parseProductTikTok(value) {
  try {
    const url = sanitizeTikTokUrl(value)
    if (!url) return null
    const [, creator, videoId] = /^https:\/\/www\.tiktok\.com\/@([^/]+)\/video\/(\d+)$/.exec(url)
    return { url, creator, videoId }
  } catch { return null }
}

export function productTikTokPlayerUrl(value, { autoplay = false } = {}) {
  const video = parseProductTikTok(value)
  return video ? `https://www.tiktok.com/player/v1/${video.videoId}?autoplay=${autoplay ? 1 : 0}&muted=1&force_muted=1&loop=0&controls=1&description=1&music_info=1` : null
}

export function hasPublishedTikTok(product) {
  return product?.publication_status === 'published' && product.activo !== false && product.activo !== 0 && !!parseProductTikTok(product.tiktok_url)
}
