import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveObjectURL} from 'node:buffer'
import {readFile} from 'node:fs/promises'
import {clearAvatarCache, fetchRebootAvatar, fetchRebootAvatars, getCachedRebootAvatar} from './src/lib/rebootAvatars.ts'

test('avatar requests share work only within a session', async t => {
  t.after(clearAvatarCache)
  const png = await readFile(new URL('./public/images/community-cutout.png', import.meta.url))
  const requests = []
  t.mock.method(globalThis, 'fetch', async path => {
    requests.push(path)
    if (path.endsWith('missing')) return new Response(null, {status:404})
    return new Response(png, {headers:{'Content-Type':'image/png'}})
  })
  const [photo, duplicate] = await Promise.all([fetchRebootAvatar(), fetchRebootAvatar()])
  assert.equal(photo, duplicate)
  assert.equal(resolveObjectURL(photo).size, png.length)
  assert.equal(await fetchRebootAvatar(), photo)
  const batch = await fetchRebootAvatars(['a+b','a+b','missing'])
  assert.equal(batch.missing, null)
  assert.equal(batch['a+b'], getCachedRebootAvatar('a+b'))
  assert.deepEqual(requests, ['/api/avatar/current','/api/avatar?login=a%2Bb','/api/avatar?login=missing'])
  const pending = fetchRebootAvatar('pending')
  clearAvatarCache()
  assert.equal(await pending, null)
  assert.equal(getCachedRebootAvatar('pending'), null)
  assert.equal(resolveObjectURL(photo), undefined)
  assert.equal(resolveObjectURL(batch['a+b']), undefined)
  assert.equal(getCachedRebootAvatar(), null)
  assert.notEqual(await fetchRebootAvatar(), photo)
})
