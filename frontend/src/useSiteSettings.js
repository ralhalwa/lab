import { useEffect, useState } from 'react'

const defaults = Object.freeze({
  backgroundCycleSeconds: 96,
  backgroundMotionEnabled: true,
})

function validSettings(value) {
  return value && Number.isInteger(value.backgroundCycleSeconds)
    && value.backgroundCycleSeconds >= 30
    && value.backgroundCycleSeconds <= 300
    && typeof value.backgroundMotionEnabled === 'boolean'
}

// Keep the landing page usable even when the API is unavailable.
export function useSiteSettings() {
  const [settings, setSettings] = useState(defaults)
  useEffect(() => {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return
    const controller = new AbortController()
    fetch('/api/site-config', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) return
      const value = await response.json()
      if (validSettings(value) && !controller.signal.aborted) {
        setSettings(value)
      }
    }).catch(() => {
      // The approved local fallback uses the same background and 96-second loop.
    })
    return () => controller.abort()
  }, [])
  return settings
}
