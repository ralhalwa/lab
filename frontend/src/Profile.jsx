import React, {useEffect, useState} from 'react'
import {Mars, Venus, NonBinary, RotateCw, LogOut} from 'lucide-react'
import {useAuth} from './auth.jsx'
import {useSiteSettings} from './useSiteSettings.js'
import Background from './Background.jsx'
import './profile.css'

import {fetchRebootAvatar,getCachedRebootAvatar} from './lib/rebootAvatars.ts'
import {fetchPart, applyPart} from './profileData.js'

const panels = ['identity','details']

function useProfile(user) {
  const [parts,setParts] = useState({pending:panels, failed:[]})
  const [photo,setPhoto] = useState(() => getCachedRebootAvatar())
  useEffect(() => {
    const controller = new AbortController()
    setParts(prev => ({...prev, pending:panels, failed:[]}))
    fetchRebootAvatar().then(url => {
      if (!controller.signal.aborted) setPhoto(url)
    })
    for (const part of panels) {
      fetchPart(part,controller.signal).then(value => {
        if (!controller.signal.aborted) setParts(prev => applyPart(prev,part,value))
      })
    }
    return () => controller.abort()
  },[user])
  return {...parts, avatar:photo}
}

function Portrait({user,photo,gender,cohort,pending}) {
  const name = [user.firstName,user.lastName].filter(Boolean).join(' ')
  const initials = name ? name.split(/\s+/).map(word=>word[0]).slice(0,2).join('') : user.login?.slice(0,2)
  const Icon = {male:Mars,female:Venus,other:NonBinary}[gender]
  const [failed,setFailed] = useState(null)
  return <section className="portrait">
    <h2>Identity</h2>
    <div className="poster-body">
      <div className="poster-art">
        <b aria-hidden="true">{user.login || 'REBOOT01'}</b>
          <div className="portrait-ring">
            {photo && failed !== photo
              ? <img src={photo} onError={()=>setFailed(photo)} alt="Profile"/>
              : <span>{initials || '—'}</span>}
            {Icon && <i role="img" aria-label={gender}><Icon size={21}/></i>}
          </div>
      </div>
      <div className="poster-text">
        <h3>{name || user.login || 'Profile unavailable'}</h3>
        {user.login && <p>@{user.login}</p>}
      </div>
      <span className="poster-tab">{pending ? 'Loading cohort…' : cohort ? 'Cohort ' + cohort : 'Cohort unavailable'}</span>
    </div>
  </section>
}

function Activity({details, pending}) {
  const project = details?.project
  const ratio = details?.auditRatio
  const hasRatio = Number.isFinite(ratio) && ratio >= 0
  const fallback = pending && !details ? 'Loading…' : 'Unavailable'
  return <div className="activity">
    <section>
      <h2>Current project</h2>
      <div className="project-line">
        <p>{project?.name || (details?.complete ? 'No project yet' : fallback)}</p>
        {project?.status && <span>{project.status}</span>}
      </div>
    </section>
    <section>
      <h2>Audit ratio</h2>
      <div className="ratio-line">
        <p>{hasRatio ? ratio.toFixed(2) : fallback}</p>
        {hasRatio && <div className="audit-balance" aria-hidden="true">
          <div><span>Given</span><span>Received</span></div>
          <div className="balance-track" style={{'--given':100 * ratio / (1 + ratio) + '%'}}/>
        </div>}
      </div>
    </section>
    {(details?.stale || (!pending && details?.partial)) &&
      <small role="status">{details.stale ? 'Showing the last saved details.' : 'Some details are unavailable.'}</small>}
  </div>
}

export default function Profile({brand}) {
  const {user} = useAuth()
  return <ProfileView key={user.id ?? user.login} brand={brand}/>
}

function ProfileView({brand}) {
  const {user,refreshUser,logout,restoreError,nextSync} = useAuth()
  const settings = useSiteSettings()
  const {identity,details,avatar,pending,failed} = useProfile(user)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState(false)
  const loading = pending.length > 0
  async function run(action) {
    setBusy(true)
    setError(false)
    try { await action() } catch { setError(true) } finally { setBusy(false) }
  }
  return <div className="site profile" style={{'--lab-background-cycle':settings.backgroundCycleSeconds+'s'}} data-background-motion={settings.backgroundMotionEnabled?'on':'off'}>
    <Background settings={settings}/>
    <header className="site-header wrap">{brand}
      <button className="button button-secondary" disabled={busy} onClick={()=>run(logout)}>Log out <LogOut size={16}/></button>
    </header>
    <main className="wrap">
      <div className="profile-title">
        <h1>My <span>Space.</span></h1>
        <div className="sync-controls">
          {nextSync && <small>Next sync {new Date(nextSync).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</small>}
          <button disabled={busy || loading} onClick={()=>run(() => refreshUser(true))}><RotateCw size={16}/> {loading?'Updating…':'Refresh'}</button>
        </div>
      </div>
      {(failed.includes('identity')) && <p className="profile-warning" role="status">
        Couldn’t update your identity. Try Refresh again.
      </p>}
      <div className="profile-layout" aria-busy={loading}>
        <Portrait pending={pending.includes('identity') && !identity} user={{...user,...identity?.user}} photo={avatar} gender={details?.gender} cohort={identity?.cohort}/>
        <Activity details={details} pending={pending.includes('details')}/>
      </div>
      <div className="hero-bottom"><span>THE LAB / REBOOT01</span><span className="bottom-line"/>
        <span role="status">{error ? 'Log out failed. Please retry.' : restoreError ? 'Unable to refresh.' : 'YOUR JOURNEY. YOUR PACE.'}</span>
      </div>
    </main>
  </div>
}
