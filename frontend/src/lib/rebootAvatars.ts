const API_URL = ''
const photos = new Map<string, {url:string, until:number}>()
const pending = new Map<string, Promise<string | null>>()
let scope = new AbortController()

function avatarProxyURL(login:string) {
  return login ? `${API_URL}/api/avatar?login=${encodeURIComponent(login)}` : '/api/avatar/current'
}

export function clearAvatarCache() {
  scope.abort()
  scope = new AbortController()
  pending.clear()
  for (const {url} of photos.values()) URL.revokeObjectURL(url)
  photos.clear()
}

export function getCachedRebootAvatar(login = '') {
  const photo = photos.get(login.trim())
  if (!photo) return null
  if (photo.until > Date.now()) return photo.url
  URL.revokeObjectURL(photo.url)
  photos.delete(login.trim())
  return null
}

export function fetchRebootAvatar(login = ''): Promise<string | null> {
  const key = login.trim()
  const cached = getCachedRebootAvatar(key)
  if (cached) return Promise.resolve(cached)
  const current = pending.get(key)
  if (current) return current
  const owner = scope
  const task = fetch(avatarProxyURL(key), {
    credentials:'same-origin', redirect:'error', cache:'no-cache',
    signal: AbortSignal.any([owner.signal,AbortSignal.timeout(60000)])
  }).then(async response => {
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null
    const blob = await response.blob()
    if (owner.signal.aborted || !blob.size) return null
    const url = URL.createObjectURL(blob)
    photos.set(key,{url,until: Date.now()+3600000})
    return url
  }).catch(()=>null).finally(()=>{
    if (owner === scope) pending.delete(key)
  })
  pending.set(key,task)
  return task
}

export async function fetchRebootAvatars(logins:string[]) {
  const unique = [...new Set(logins.map(login=>login.trim()).filter(Boolean))]
  return Object.fromEntries(await Promise.all(unique.map(async login =>
    [login,await fetchRebootAvatar(login)] as const
  )))
}
