import Calendar from './Calendar.jsx'
import Labs, {Groups} from './Labs.jsx'
import Portrait from './Portrait.jsx'
import StudentAccess from './StudentAccess.jsx'
import ProjectMap from './ProjectMap.jsx'
import React, {useEffect, useState} from 'react'
import {ArrowLeft, RotateCw, LogOut, LayoutDashboard, Orbit, Layers3, CalendarDays, UsersRound} from 'lucide-react'
import {useAuth} from './auth.jsx'
import {useSiteSettings} from './useSiteSettings.js'
import Background from './Background.jsx'
import './profile.css'

import {fetchRebootAvatar,getCachedRebootAvatar} from './lib/rebootAvatars.ts'
import {fetchPart, applyPart} from './profileData.js'

const panels = ['identity','details','level','xp','curriculum']

function useProfile(user,student) {
  const [parts,setParts] = useState({pending:panels, failed:[]})
  const [photo,setPhoto] = useState(() => getCachedRebootAvatar(student))
  useEffect(() => {
    const controller = new AbortController()
    setParts(prev => ({...prev, pending:panels, failed:[]}))
    fetchRebootAvatar(student).then(url => {
      if (!controller.signal.aborted) setPhoto(url)
    })
    for (const part of panels) {
      fetchPart(part,controller.signal,student).then(value => {
        if (!controller.signal.aborted) setParts(prev => applyPart(prev,part,value))
      })
    }
    return () => controller.abort()
  },[user,student])
  return {...parts, avatar:photo}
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
  ['#labs', 'Labs', Orbit],
  ['#groups', 'Groups', Layers3, true],
  ['#users', 'Users', UsersRound, true],
  ['#calendar', 'Calendar', CalendarDays],
]

function WorkspaceNav({page,avatar,user}) {
  const {isAdmin} = useAuth()
  const [broken,setBroken] = useState(null)
  const initials = ([user.firstName?.[0],user.lastName?.[0]].join('') || user.login?.slice(0,2) || '–').toUpperCase()
  useEffect(() => {
    window.scrollTo({top:0, behavior:'instant'})
  }, [page])
  return <nav className="workspace-nav" aria-label="Student workspace">
    {sections.filter(([,,,adminOnly])=>isAdmin || !adminOnly).map(([href,label,Icon]) =>
      <a key={href} href={href} aria-current={page === href ? 'page' : page.startsWith(href+'/') ? 'location' : undefined}>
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

export default function Profile({brand,page}) {
  const {user,isAdmin} = useAuth()
  const viewing = page.startsWith('#users/')
  const member = page.match(/^(#labs\/\d+\/members)\/([^/]+)$/)
  let student = ''
  if (viewing || member) {
    try { student = decodeURIComponent(member ? member[2] : page.slice(7)) } catch { student = '' }
  }
  const restricted = (page === '#groups' || page === '#users' || viewing) && !isAdmin
  useEffect(()=>{if (restricted) location.replace('#app')},[restricted])
  if (restricted) return null
  if (viewing && !student) return <a href="#users">Back to students</a>
  if (member && !student) return <a href={member[1]}>Back to members</a>
  return <ProfileView roster={member?.[1]} key={JSON.stringify([user.id ?? user.login,student])} student={student} brand={brand} page={page}/>
}

function ProfileView({brand,page,student,roster}) {
  const {user,refreshUser,logout,restoreError,nextSync} = useAuth()
  const settings = useSiteSettings()
  const {identity,details,level,xp,curriculum,avatar,pending,failed} = useProfile(user,student)
  const [ownPhoto,setOwnPhoto] = useState(()=>getCachedRebootAvatar())
  useEffect(()=>{
    if (student) fetchRebootAvatar().then(setOwnPhoto)
  },[student,user])
  const projectMap = <ProjectMap curriculum={curriculum} loading={pending.some(part=>['curriculum','details','xp'].includes(part))} history={xp?.history} project={details?.project} projects={details?.projects}/>
  const target = student ? {login:student} : user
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
      <WorkspaceNav page={roster || (student ? '#users' : page)} avatar={student ? ownPhoto : avatar} user={user}/>
      <button className="button button-secondary" disabled={busy} onClick={()=>run(logout)}>Log out <LogOut size={16}/></button>
    </header>
    {page === '#dashboard' ? <main aria-label="Dashboard">
      {error && <p className="wrap" role="alert">Log out failed. Please retry.</p>}
    </main> : <main className="wrap">
      {student && <div className="profile-title student-heading">
        <h1>Student <span>Profile.</span></h1>
        <a className="text-link" href={roster || "#users"}><ArrowLeft size={17}/> {roster ? "Back to members" : "Back to students"}</a>
      </div>}
      {student && !pending.includes('identity') && !identity && <p className="profile-warning" role="status">Couldn’t load this student’s identity.</p>}
      {page === '#app' && <div className="profile-title">
        <h1>My <span>Space.</span></h1>
        <div className="sync-controls">
          {nextSync && <small>Next sync {new Date(nextSync).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</small>}
          <button disabled={busy || loading} onClick={()=>run(() => refreshUser(true))}><RotateCw size={16}/> {loading?'Updating…':'Refresh'}</button>
        </div>
      </div>}
      {page === '#app' && failed.includes('identity') && <p className="profile-warning" role="status">
        Couldn’t update your identity. Try Refresh again.
      </p>}
      {page === '#calendar' ? <Calendar account={user.id ?? user.login} history={xp?.history}/> : !student && (page === '#labs' || page.startsWith('#labs/')) ? <Labs page={page}/> : page === '#groups' ? <Groups/> : page === '#users' ? <StudentAccess/> :
        <div className="profile-layout" aria-busy={loading}>
        <Portrait student={student} pending={pending.includes('identity') && !identity} user={{...target,...identity?.user}} photo={avatar} gender={identity?.gender || details?.gender} cohort={identity?.cohort}/>
        <Activity details={details} pending={pending.includes('details')}>
          <Experience level={level} xp={xp} pending={pending} failed={failed}/>
        </Activity>
      </div>}
      {(student || page === '#app') && projectMap}
      <div className="hero-bottom"><span>THE LAB / REBOOT01</span><span className="bottom-line"/>
        <span role="status">{error ? 'Log out failed. Please retry.' : restoreError ? 'Unable to refresh.' : 'YOUR JOURNEY. YOUR PACE.'}</span>
      </div>
    </main>}
  </div>
}
