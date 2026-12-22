// Read-only requests. Retry temporary failures once, never authorization errors.
export async function fetchPart(part, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch('/api/auth/' + part, {
        method: 'POST', headers: {'X-Lab-Request':'1'},
        signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]), redirect: 'error'
      })
      if (response.ok) return await response.json()
      if (response.status < 500) {
        return {denied:true}
      }
    } catch {
      if (signal.aborted) return
    }
    if (!attempt) await new Promise(resolve => setTimeout(resolve, 900))
    if (signal.aborted) return
  }
}

export function applyPart(previous, part, value) {
  const failed = value === undefined
  return {
    ...previous,
    [part]: failed ? previous[part] ?? null : value?.denied ? null : value,
    pending: previous.pending.filter(key => key !== part),
    failed: failed ? [...previous.failed, part] : previous.failed
  }
}
