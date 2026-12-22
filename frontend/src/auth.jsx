import {clearAvatarCache} from './lib/rebootAvatars.ts'
import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react'

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

async function request(action, body, force = false) {
  const response = await fetch('/api/auth/' + action, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    headers: {'Content-Type':'application/json', 'X-Lab-Request':'1', ...(force ? {'X-Lab-Refresh':'1'} : {})},
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  })
  if (response.status === 401 && action === 'session') return null
  if (!response.ok) {
    const messages = {
      400: 'Enter your username or email and password.',
      401: 'Invalid username or password.',
      403: 'Your Reboot01 account doesn’t have access to The Lab yet. Ask an admin to add you.',
      429: 'Too many attempts. Please try again later.'
    }
    throw new Error(messages[response.status] || 'Could not reach Reboot01. Please try again.')
  }
  if (action === 'logout') return null
  const data = await response.json()
  if (!data.user || !Number.isFinite(data.expiresAt)) throw new Error('Invalid session response.')
  return data
}

export function AuthProvider({children}) {
  const [session,setSession] = useState(null)
  const [isLoading,setLoading] = useState(true)
  const [restoreError,setRestoreError] = useState(false)
  const version = useRef(0)
  const avatarScope = useRef(null)
  const resetPhotos = useCallback(data => {
    const key = data ? JSON.stringify([data.user.id,data.user.login,data.expiresAt,data.nextSync]) : null
    if (!data || key !== avatarScope.current) clearAvatarCache()
    avatarScope.current = key
  }, [])

  const refreshUser = useCallback(async (force = false) => {
    const current = ++version.current
    try {
      const data = await request('session', undefined, force === true)
      if (current === version.current) {
        resetPhotos(data)
        setSession(previous => previous && data && previous.nextSync === data.nextSync &&
          previous.user.id === data.user.id && previous.expiresAt === data.expiresAt ? previous : data)
        setRestoreError(false)
      }
      return data?.user
    } catch {
      if (current === version.current) setRestoreError(true)
    } finally {
      if (current === version.current) setLoading(false)
    }
  }, [resetPhotos])

  useEffect(() => { refreshUser() }, [refreshUser])
  useEffect(() => {
    if (!session) return
    let timer
    function check() {
      const left = session.expiresAt * 1000 - Date.now()
      if (left <= 0) {
        version.current++
        resetPhotos(null)
        setSession(null)
        setRestoreError(false)
        location.replace('#login')
      } else timer = setTimeout(check, Math.min(left, 2147483647))
    }
    check()
    let syncTimer
    if (session.nextSync) {
      const delay = Math.max(1000, session.nextSync - Date.now() + 100)
      syncTimer = restoreError
        ? setInterval(() => refreshUser(), 60000)
        : setTimeout(() => refreshUser(), delay)
    }
    const resume = () => { if (!document.hidden) refreshUser() }
    document.addEventListener('visibilitychange', resume)
    return () => {
      clearTimeout(timer)
      clearTimeout(syncTimer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [session, refreshUser, restoreError, resetPhotos])

  async function login(identifier,password) {
    version.current++
    const data = await request('login',{identifier:identifier.trim(), password})
    setRestoreError(false)
    resetPhotos(data)
    setSession(data)
    location.replace('#app')
  }

  async function logout() {
    version.current++
    await request('logout')
    version.current++
    resetPhotos(null)
    setSession(null)
    setRestoreError(false)
    location.replace('#login')
  }

  return <AuthContext.Provider value={{isAdmin:session?.isAdmin === true, user:session?.user ?? null, isAuthenticated:!!session,
    isLoading, login, logout, refreshUser, restoreError, nextSync:session?.nextSync}}>{children}</AuthContext.Provider>
}

export function ProtectedRoute({children}) {
  const {isAuthenticated,isLoading,restoreError,refreshUser} = useAuth()
  useEffect(() => {
    if (!isLoading && !isAuthenticated && !restoreError) location.replace('#login')
  },[isLoading,isAuthenticated,restoreError])
  if (isLoading) return <p role="status" className="session-status">Restoring your session…</p>
  if (isAuthenticated) return children
  if (restoreError) return <div className="session-status">Couldn’t check your session. <button className="button button-secondary" onClick={refreshUser}>Retry</button> <a href="#top">Home</a></div>
  return null
}
