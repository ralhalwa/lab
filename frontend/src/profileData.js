// Read-only requests. Retry temporary failures once, never authorization errors.
export async function fetchPart(part, signal, student = '') {
  const action = student ? (part === 'identity' ? 'student-card' : 'student-profile') : part
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch('/api/auth/' + action, {
        method: 'POST', headers: {'X-Lab-Request':'1','Content-Type':'application/json'},
        body: student ? JSON.stringify({identifier:student,panel:part}) : undefined,
        signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]), redirect: 'error'
      })
      if (response.ok) {
        const data = await response.json()
        if (action === 'student-card') return {user:{login:student,firstName:data.firstName,lastName:data.lastName},gender:data.gender,cohort:data.cohort}
        return data
      }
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
