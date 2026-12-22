import ProjectMap from './ProjectMap.jsx'
import React, {useEffect, useState} from 'react'
import {Mars, Venus, NonBinary, RotateCw, LogOut, LayoutDashboard, UsersRound, Search} from 'lucide-react'
import {useAuth} from './auth.jsx'
import {useSiteSettings} from './useSiteSettings.js'
import Background from './Background.jsx'
import './profile.css'

import {fetchRebootAvatar,getCachedRebootAvatar} from './lib/rebootAvatars.ts'
import {fetchPart, applyPart} from './profileData.js'

const panels = ['identity','details','level','xp','curriculum']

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

function xpUnits(value) {
  const scale = value >= 1e6 ? 1e6 : value >= 1000 ? 1000 : 1
  const unit = scale === 1e6 ? 'MB' : scale === 1000 ? 'KB' : 'B'
  return (value / scale).toLocaleString('en', {maximumFractionDigits: 2}) + ' ' + unit
}

function Experience({level, xp, pending, failed}) {
  const [cursor, setCursor] = useState(null)
  const history = xp?.history ?? []
  const total = history.at(-1)?.total ?? 0
  const last = history.length - 1
  const index = cursor == null ? last : Math.min(cursor, last)
  const point = history[index]
  const x = i => 600 * (i + 1) / history.length
  const y = amount => 70 - 64 * amount / Math.max(total, 1)
  const line = 'M0 70' + history.map((row,i) => ` L${x(i)} ${y(row.total)}`).join('')
  const caption = point && `${point.name} · +${xpUnits(point.earned)} · ${xpUnits(point.total)} total`
  return <section className="experience">
    <div className="level-mark">
      <h2>Level</h2>
      <strong>{level?.level ?? (pending.includes('level') ? '…' : '—')}</strong>
    </div>
    <div className="xp-history">
      <div className="xp-heading">
        <h2>Total XP</h2>
        <strong title={xp ? total.toLocaleString('en') + ' bytes' : undefined}>
          {xp ? xpUnits(total) : pending.includes('xp') ? 'Loading…' : 'Unavailable'}
        </strong>
      </div>
      {['level','xp'].some(key=>failed.includes(key)) && <small role="status">Couldn’t sync all results. Try Refresh.</small>}
      {point && <>
        <div className="xp-plot" onPointerLeave={() => setCursor(null)}>
          <svg viewBox="0 0 600 76" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="xp-line"><stop stopColor="#bb9aff"/><stop offset="1" stopColor="#76f6db"/></linearGradient>
              <linearGradient id="xp-fill" x2="0" y2="1"><stop stopColor="#76f6db" stopOpacity=".26"/><stop offset="1" stopColor="#76f6db" stopOpacity="0"/></linearGradient>
            </defs>
            <path d={line + ' V76 H0 Z'} fill="url(#xp-fill)"/>
            <path d={line} fill="none" stroke="url(#xp-line)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
          </svg>
          <i style={{left:x(index)/6+'%',top:y(point.total)/76*100+'%'}}/>
          {last > 0 && <input type="range" min="0" max={last} value={index}
            aria-label="XP by award" aria-valuetext={caption}
            onChange={event=>setCursor(event.target.valueAsNumber)}
            onPointerMove={event=>{
              const rect = event.currentTarget.getBoundingClientRect()
              setCursor(Math.max(0,Math.min(last,Math.round((event.clientX-rect.left)/rect.width*history.length)-1)))
            }}
            onBlur={()=>setCursor(null)}/>}
        </div>
        <div className="xp-caption">{caption}</div>
      </>}
    </div>
  </section>
}

function Activity({details, pending, children}) {
  const project = details?.project
  const ratio = details?.auditRatio
  const hasRatio = Number.isFinite(ratio) && ratio >= 0
  const fallback = pending && !details ? 'Loading…' : 'Unavailable'
  return <div className="activity">
    {children}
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

const sections = [
  ['#dashboard', 'Dashboard', LayoutDashboard],
  ['#users', 'Users', UsersRound],
]

function WorkspaceNav({page,avatar,user}) {
  const [broken,setBroken] = useState(null)
  const initials = ([user.firstName?.[0],user.lastName?.[0]].join('') || user.login?.slice(0,2) || '–').toUpperCase()
  useEffect(() => {
    window.scrollTo({top:0, behavior:'instant'})
  }, [page])
  return <nav className="workspace-nav" aria-label="Student workspace">
    {sections.map(([href,label,Icon]) =>
      <a key={href} href={href} aria-current={page === href ? 'page' : undefined}>
        <Icon size={17} strokeWidth={1.65} aria-hidden="true"/>{label}
      </a>
    )}
    <a className="profile-link" href="#app" aria-current={page === '#app' ? 'page' : undefined}>
      <span aria-hidden="true">
        {avatar && avatar !== broken ? <img src={avatar} alt="" onError={()=>setBroken(avatar)}/> : initials}
      </span>
      Profile
    </a>
  </nav>
}

function UserLookup({user, avatar}) {
  const [search,setSearch] = useState('')
  const [result,setResult] = useState(null)
  const [busy,setBusy] = useState(false)
  const login = search.trim().replace(/^@/, '').trim()
  async function lookup(event) {
    event.preventDefault()
    if (!login || busy) return
    setBusy(true)
    const photo = await fetchRebootAvatar(login)
    setResult({login,photo})
    setBusy(false)
  }
  return <div className="user-lookup">
    <form onSubmit={lookup}>
      <label htmlFor="student-login">Find a student photo by exact Reboot01 username</label>
      <div>
        <input id="student-login" value={search} placeholder="@username" maxLength={256}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          onChange={e=>{setSearch(e.target.value);setResult(null)}} disabled={busy}/>
        <button className="button button-secondary" disabled={!login || busy}>
          <Search size={16}/>{busy ? 'Searching…' : 'Search'}
        </button>
      </div>
    </form>
    <div role="status">
      {result && !result.photo && <p>No photo available to you for @{result.login}.</p>}
      {result?.photo && result.login !== user.login && <div className="student-row">
        <img src={result.photo} alt=""/>@{result.login}
      </div>}
    </div>
    <a className="student-row" href="#app">
      {avatar && <img src={avatar} alt=""/>}@{user.login}<small>Your profile ↗</small>
    </a>
  </div>
}

export default function Profile({brand,page}) {
  const {user} = useAuth()
  return <ProfileView key={user.id ?? user.login} brand={brand} page={page}/>
}

function ProfileView({brand,page}) {
  const {user,refreshUser,logout,restoreError,nextSync} = useAuth()
  const settings = useSiteSettings()
  const {identity,details,level,xp,curriculum,avatar,pending,failed} = useProfile(user)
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
      <WorkspaceNav page={page} avatar={avatar} user={user}/>
      <button className="button button-secondary" disabled={busy} onClick={()=>run(logout)}>Log out <LogOut size={16}/></button>
    </header>
    {page === '#dashboard' ? <main aria-label="Dashboard">
      {error && <p className="wrap" role="alert">Log out failed. Please retry.</p>}
    </main> : <main className="wrap">
      <div className="profile-title">
        <h1> {page === '#app' ? <>My <span>Space.</span></> : <>Users<span>.</span></>}</h1>
        <div className="sync-controls">
          {nextSync && <small>Next sync {new Date(nextSync).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</small>}
          <button disabled={busy || loading} onClick={()=>run(() => refreshUser(true))}><RotateCw size={16}/> {loading?'Updating…':'Refresh'}</button>
        </div>
      </div>
      {page === '#app' && failed.includes('identity') && <p className="profile-warning" role="status">
        Couldn’t update your identity. Try Refresh again.
      </p>}
      {page === '#users' ? <UserLookup key={nextSync} user={user} avatar={avatar}/> :
        <div className="profile-layout" aria-busy={loading}>
        <Portrait pending={pending.includes('identity') && !identity} user={{...user,...identity?.user}} photo={avatar} gender={details?.gender} cohort={identity?.cohort}/>
        <Activity details={details} pending={pending.includes('details')}>
          <Experience level={level} xp={xp} pending={pending} failed={failed}/>
        </Activity>
      </div>}
      {page === '#app' && <ProjectMap curriculum={curriculum} loading={pending.includes('curriculum')} history={xp?.history} project={details?.project} projects={details?.projects}/>}
      <div className="hero-bottom"><span>THE LAB / REBOOT01</span><span className="bottom-line"/>
        <span role="status">{error ? 'Log out failed. Please retry.' : restoreError ? 'Unable to refresh.' : 'YOUR JOURNEY. YOUR PACE.'}</span>
      </div>
    </main>}
  </div>
}
