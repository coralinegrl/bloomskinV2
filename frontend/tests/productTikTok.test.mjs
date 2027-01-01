import test from 'node:test'
import assert from 'node:assert/strict'
import { hasPublishedTikTok, parseProductTikTok, productTikTokPlayerUrl, sanitizeTikTokUrl } from '../src/utils/productTikTok.mjs'

const url = 'https://www.tiktok.com/@Bloom.skin_1/video/6718335390845095173'

test('an optional TikTok URL stays null; invalid legacy values are not embedded', () => {
  for (const value of [null, undefined, '']) {
    assert.equal(sanitizeTikTokUrl(value), null)
    assert.equal(parseProductTikTok(value), null)
    assert.equal(productTikTokPlayerUrl(value), null)
  }
})

test('canonical URLs strip query and hash without changing the creator or numeric ID', () => {
  for (const value of [url, url + '?share=1#video', url + '#video', url + '?', url + '#']) {
    assert.equal(sanitizeTikTokUrl(value), url)
    assert.deepEqual(parseProductTikTok(value), { url, creator: 'Bloom.skin_1', videoId: '6718335390845095173' })
  }
  assert.equal(sanitizeTikTokUrl(url.replace('https://www.tiktok.com', 'HTTPS://WWW.TIKTOK.COM')), url)
})

test('authority, literal route and unsafe input rejection match the backend contract', () => {
  const invalid = [
    1, false, [], {}, ' ', ' ' + url, url + '\n', url + '\t', url + '\u200b',
    url.replace('https:', 'http:'), url.replace('www.', ''), url.replace('www.', 'm.'),
    'https://vm.tiktok.com/QA/', 'https://vt.tiktok.com/QA/',
    url.replace('www.tiktok.com', 'www.tiktok.com.evil.test'), url.replace('www.tiktok.com', 'www.tiktok.com.'),
    url.replace('www.tiktok.com', 'www.tiktok.com:443'), url.replace('www.tiktok.com', 'www.tiktok.com:8443'),
    url.replace('www.tiktok.com', 'user@www.tiktok.com'), url.replace('www.tiktok.com', 'user:pass@www.tiktok.com'),
    url.replace('/@', '//edge/../@'), url.replace('/@', '/edge/../@'), url.replace('/@', '/%40'),
    url.replace('/video/', '/photo/'), url.replace('/video/', '/VIDEO/'), url + '/', url + '/extra',
    url.replace('Bloom.skin_1', ''), url.replace('Bloom.skin_1', 'a'.repeat(25)), url.replace('Bloom.skin_1', 'bloom-skin'),
    url.replace('Bloom.skin_1', 'niña'), url.replace('Bloom.skin_1', 'user%2Ename'),
    url.replace('6718335390845095173', '12345678901234'), url.replace('6718335390845095173', '012345678901234'),
    url.replace('6718335390845095173', '18446744073709551616'), url.replace('6718335390845095173', '999999999999999999999'),
    url + '?x=%20', url + '?x=one two', url + '#<script>', url + '#"', url + "#'", url + '#`', url + '#\\',
    '<iframe src="' + url + '"></iframe>', 'javascript:alert(1)', 'data:text/html,evil',
  ]
  for (const value of invalid) {
    assert.throws(() => sanitizeTikTokUrl(value), TypeError, JSON.stringify(value))
    assert.equal(parseProductTikTok(value), null, JSON.stringify(value))
    assert.equal(productTikTokPlayerUrl(value), null, JSON.stringify(value))
  }
})

test('length, creator and uint64 boundaries use strings, never rounded Numbers', () => {
  const maximum = 'https://www.tiktok.com/@' + 'a'.repeat(24) + '/video/18446744073709551615'
  assert.equal(sanitizeTikTokUrl(maximum), maximum)
  for (const id of ['100000000000000', '9007199254740993', '18446744073709551615']) {
    assert.equal(parseProductTikTok(url.replace('6718335390845095173', id)).videoId, id)
  }
  const atLimit = url + '?' + 'a'.repeat(499 - url.length)
  assert.equal(atLimit.length, 500)
  assert.equal(sanitizeTikTokUrl(atLimit), url)
  assert.throws(() => sanitizeTikTokUrl(atLimit + 'a'), TypeError)
})

test('official player URL is always forced silent with attribution, controls and no loop', () => {
  for (const autoplay of [false, true]) {
    const player = new URL(productTikTokPlayerUrl(url + '?share=1', { autoplay }))
    assert.equal(player.origin, 'https://www.tiktok.com')
    assert.equal(player.pathname, '/player/v1/6718335390845095173')
    assert.deepEqual(Object.fromEntries(player.searchParams), { autoplay: autoplay ? '1' : '0', muted: '1', force_muted: '1', loop: '0', controls: '1', description: '1', music_info: '1' })
  }
  assert.equal(new URL(productTikTokPlayerUrl(url)).searchParams.get('autoplay'), '0')
})

test('home accepts only explicitly published, active products with a verified URL', () => {
  const product = { id: 1, activo: true, publication_status: 'published', tiktok_url: url }
  assert.equal(hasPublishedTikTok(product), true)
  for (const patch of [{ activo: false }, { activo: 0 }, { publication_status: 'draft' }, { publication_status: undefined }, { publication_status: 'archived' }, { tiktok_url: null }, { tiktok_url: 'https://vm.tiktok.com/QA/' }]) {
    assert.equal(hasPublishedTikTok({ ...product, ...patch }), false)
  }
  assert.equal(hasPublishedTikTok(null), false)
})
