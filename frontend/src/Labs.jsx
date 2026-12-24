import tapeStrip from './tape-strip.png'
import Calendar from './Calendar.jsx'
import TaskWork from './TaskWork.jsx'
import LabStream,{useLabData} from './LabStream.jsx'
import React, {useEffect, useRef, useState} from 'react'
import {CalendarDays, ClipboardCheck, ArrowDown, ArrowLeft, ArrowUpRight, Check, Plus, Search, SlidersHorizontal, Radio, Star, UsersRound, Trash2, X} from 'lucide-react'
import {useAuth} from './auth.jsx'
import {StudentAvatar, StudentGrid} from './StudentAccess.jsx'
import {GroupCard, VinylIntro} from './Vinyl.jsx'
import LabMap from './LabMap.jsx'
import './labs.css'
import './labs-intro.css'

const themes = ['orbit','pulse','nova']
const blank = {name:'',theme:'orbit',members:[]}

async function call(action, body, signal) {
  const res = await fetch('/api/auth/'+action, {
    method:'POST', headers:{'X-Lab-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify(body), signal:AbortSignal.any([AbortSignal.timeout(15000),...(signal?[signal]:[])])
  })
  if (!res.ok) throw new Error(({
    400:'Check the name and selected members.',
    401:'Please sign in again.',
    403:'Only admins can manage rosters.',
    409:action==='delete-lab' ? 'This lab changed or was already deleted. Reload Labs to see the latest roster.' :
      'That name is taken or the roster changed. Check the name or reload the page.'
  })[res.status] || 'Couldn’t sync rosters. Please try again.')
  if (res.status!==204) return res.json()
}

function Cassette({lab,decorative=false}) {
  const name = lab.name.trim().toUpperCase() || 'YOUR LAB'
  const letters = Array.from(name)
  const middle = Math.ceil(letters.length / 2)
  // Prefer a nearby word boundary while keeping both rows readable.
  const split = letters.reduce((best,letter,i)=>
    letter===' ' && Math.abs(i-middle)<Math.abs(best-middle) ? i : best,Infinity)
  const cut = Math.abs(split-middle)<=3 ? split : middle
  const lines = letters.length > 15 ? [letters.slice(0,cut).join('').trim(),letters.slice(cut).join('').trim()] : [name]
  const count = lab.members.length
  return <span className="cassette" data-theme={lab.theme} title={lab.name}>
    <svg viewBox="0 0 680 416" aria-hidden="true">
      {lines.map((line,i)=><text key={i} x="0" y="0"
        transform={'translate(340 '+(lines.length===1?107:84+i*31)+') skewX(-15)'}
        fontSize={lines.length===1?54:29} textAnchor="middle"
        textLength={Math.min(308,Array.from(line).length*(lines.length===1?37:20))}
        lengthAdjust="spacingAndGlyphs">{line}</text>)}
      {!decorative && [220,460].map(x=><g key={x} transform={'translate('+x+' 195)'}>
        <g className="spindle">
          <path d="M-53 0A53 53 0 0 1-39-36M53 0A53 53 0 0 1 39 36"
            fill="none" stroke="#fff" opacity=".7" strokeWidth="4" strokeLinecap="round"/>
          {Array.from({length:8},(_,i)=><rect key={i} x="-4" y="-33" width="8" height="7"
            fill="#e7d6ff" transform={'rotate('+i*45+')'}/>)}
        </g>
      </g>)}
    </svg>
    {decorative ? <><i className="intro-hub"/><i className="intro-hub"/></> :
    <span>{count} {count===1?'member':'members'}</span>}
  </span>
}

const introTapes = [
  {theme:'orbit',name:'The Lab.'},
  {theme:'pulse',name:'The Lab.'},
  {theme:'nova',name:'Side B'}
]

function LabsIntro({directory}) {
  const intro = useRef(null)
  useEffect(()=>{
    const scene = intro.current
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (any-pointer: fine)')
    const layers = scene.querySelectorAll('.air-tape > div')
    let frame, pan = 0
    function draw() {
      frame = null
      layers.forEach(layer=>{layer.style.transform = 'translate3d(calc('+pan+' * var(--drift)),0,0)'})
    }
    function move(event) {
      if (event.pointerType!=='mouse' || !motion.matches) return
      pan = event.type==='pointerleave' ? 0 : event.clientX / window.innerWidth - .5
      if (frame == null) frame = requestAnimationFrame(draw)
    }
    scene.addEventListener('pointermove',move)
    scene.addEventListener('pointerleave',move)
    return ()=>{
      cancelAnimationFrame(frame)
      scene.removeEventListener('pointermove',move)
      scene.removeEventListener('pointerleave',move)
    }
  },[])
  function explore() {
    directory.current.focus({preventScroll:true})
    directory.current.scrollIntoView({block:'start'})
  }
  return <section ref={intro} className="labs-intro" aria-label="Labs">
    <div className="tape-stage" aria-hidden="true">
      <svg className="tape-ribbon" viewBox="0 0 900 172" preserveAspectRatio="none">
        <defs>
          <linearGradient id="tape-film">
            {['#171024','#7a46ab','#e8caff','#38274e','#140e1d','#ab83dc','#edd5ff','#311b47','#100c19','#44305d','#cba7f4','#ffdeff','#603e83','#161122','#372357','#d8b9fb','#563479','#171023'].map((color,i)=>
              <stop key={i} offset={i/17} stopColor={color}/>)}
          </linearGradient>
        </defs>
        <path fill="url(#tape-film)" stroke="#e3bdff" strokeOpacity=".25" d="M0 0C130 5 4 135 154 97S298 69 424 115S569 3 674 36S677 195 900 79L900 97C669 210 776 80 674 55S557 179 424 125S285 80 154 115S82 23 0 14Z"/>
      </svg>
      {introTapes.map(tape=><div key={tape.theme} className={'air-tape air-'+tape.theme}>
        <div><Cassette decorative lab={{...tape,members:[]}}/></div>
      </div>)}
    </div>
    <div className="play-copy">
      <h1>Press <span>play.</span></h1>
      <button type="button" onClick={explore}><ArrowDown size={19}/> Explore labs</button>
    </div>
  </section>
}

function DeleteRoster({lab,onDeleted,group}) {
  const kind = group ? 'group' : 'lab'
  const confirmation = useRef(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function remove() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const {id,name,revision} = lab
      await call('delete-'+kind,{id,name,revision})
      onDeleted()
    } catch (err) {
      setError(err.name==='Error'?err.message:'Couldn’t confirm deletion. Reload the page to check.')
      setBusy(false)
    }
  }
  return <>
    <button type="button" className="lab-remove" aria-haspopup="dialog"
      onClick={()=>{setError('');confirmation.current.showModal()}}>
      <Trash2 size={16}/> Delete {kind}
    </button>
    <dialog ref={confirmation} className="access-dialog student-dialog delete-dialog"
      aria-labelledby="delete-lab-title" aria-describedby="delete-lab-description"
      onCancel={event=>{if(busy) event.preventDefault()}}>
      <div className="student-dialog-body">
        <h2 id="delete-lab-title">Delete {kind}<span>?</span></h2>
        {group ? <GroupCard group={lab}/> : <Cassette lab={lab}/>}
        <p id="delete-lab-description">Permanently delete <strong>{lab.name}</strong> and its roster? {group?'Existing labs and student accounts stay unchanged.':'Students keep their accounts and access to other labs.'}</p>
        {error && <p role="alert">{error}</p>}
        <div className="delete-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={()=>confirmation.current.close()}>Cancel</button>
          <button type="button" className="button" disabled={busy} onClick={remove}>{busy?'Deleting…':'Delete '+kind}</button>
        </div>
      </div>
    </dialog>
  </>
}

function RosterDialog({initial,onClose,onSaved,onDeleted,group=false}) {
  const kind = group ? 'group' : 'lab'
  const dialog = useRef(null)
  const [lab,setLab] = useState(initial)
  const [students,setStudents] = useState(null)
  const [scope,setScope] = useState(initial.members.length ? 'Members' : 'Students')
  const membersOnly = scope==='Members'
  const [filter,setFilter] = useState('')
  const [error,setError] = useState('')
  const [saving,setSaving] = useState(false)
  const [retry,setRetry] = useState(0)
  const canSave = students && !saving && lab.name.trim() && (!group || lab.members.length>0)
  useEffect(()=>{
    dialog.current.showModal()
    const controller = new AbortController()
    call('students',undefined,controller.signal).then(setStudents).catch(()=>{
      if (!controller.signal.aborted) setStudents(false)
    })
    return ()=>controller.abort()
  },[retry])

  function toggle(login) {
    const members = lab.members.includes(login) ? lab.members.filter(m=>m!==login) : [...lab.members,login]
    setLab({...lab,members})
  }
  async function save(event) {
    event.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError('')
    try {
      await call('save-'+kind,lab)
      onSaved()
    } catch (err) {
      setError(err.name==='Error'?err.message:'Couldn’t confirm changes. Refresh to check.')
      setSaving(false)
    }
  }
  const results = students && (membersOnly ? lab.members : students).filter(login=>login.toLowerCase().includes(filter.trim().replace(/^@/,'').toLowerCase()))
  return <dialog ref={dialog} className="access-dialog student-dialog lab-dialog" aria-labelledby="lab-title"
    onCancel={e=>{if(saving)e.preventDefault()}} onClose={e=>{if(e.target===dialog.current)onClose()}}
    onClick={e=>{if(e.target===dialog.current && !saving)onClose()}}>
    <div className="student-dialog-body">
      <button className="login-close" aria-label="Close" disabled={saving} onClick={onClose}><X/></button>
      <h2 id="lab-title">{(lab.id?'Manage ':'Create ')+kind}<span>.</span></h2>
      <form className="access-columns" onSubmit={save}>
        <div>
          {group ? <GroupCard group={lab}/> : <Cassette lab={lab}/>}
          <label className="lab-field">{group?'Group':'Lab'} name
            <input value={lab.name} required maxLength={48} placeholder={'Name your '+kind} disabled={saving}
              onChange={e=>setLab({...lab,name:e.target.value})}/>
          </label>
          {!group && <div className="lab-themes" role="group" aria-label="Lab design">
            {themes.map(theme=><button key={theme} type="button" data-theme={theme} aria-pressed={lab.theme===theme}
              disabled={saving} onClick={()=>setLab({...lab,theme})}>{theme}</button>)}
          </div>}
          {initial.id && !saving && <DeleteRoster group={group} lab={initial} onDeleted={onDeleted}/>}
        </div>
        <div className="lab-picker">
          <div className="lab-scope">
            {(group?['Members','Students']:['Members','Students','Groups']).map(tab=>
              <button key={tab} type="button" aria-pressed={scope===tab}
                onClick={()=>{setScope(tab);setFilter('')}}>{tab}{tab==='Members' && ' ('+lab.members.length+')'}</button>)}
          </div>
          <div className="directory-search"><Search size={17}/>
            <input type="search" aria-label={'Search '+scope.toLowerCase()} placeholder={'Search '+scope.toLowerCase()}
              value={filter} onChange={e=>setFilter(e.target.value)}/>
          </div>
          {scope==='Groups' ? <GroupPicker filter={filter} members={lab.members} saving={saving}
            add={members=>setLab({...lab,members})}/> : <div className="directory-results" key={scope}>
            {students===null && <p>Loading students…</p>}
            {students===false && <button type="button" className="button button-secondary" onClick={()=>{setStudents(null);setRetry(retry+1)}}>Retry loading students</button>}
            {results && !results.length && <p>{membersOnly && !lab.members.length?'Choose Students to add members.':students.length?'No matches.':<>No students yet. <a href="#users">Add students ↗</a></>}</p>}
            {results && results.map(login=>{
              const content = <><StudentAvatar login={login}/><span>@{login}</span></>
              const selected = lab.members.includes(login)
              return <button type="button" className="directory-match" aria-pressed={selected} disabled={saving}
                key={login} onClick={()=>toggle(login)}>{content}{selected?<Check size={18}/>:<Plus size={18}/>}</button>
            })}
          </div>}
          {error && <p role="alert">{error}</p>}
          <button className="button button-primary" disabled={!canSave}>
            {saving?'Saving…':lab.id?'Save changes':'Create '+kind} <ArrowUpRight size={18}/>
          </button>
        </div>
      </form>
    </div>
  </dialog>
}

function ManageLab({lab,onEdit}) {
  return <button type="button" className="manage-lab" aria-haspopup="dialog"
    aria-label={'Manage lab '+lab.name} onClick={()=>onEdit(lab)}>
    <SlidersHorizontal size={16}/> Manage lab
  </button>
}

function BackToLabs() {
  return <a className="text-link lab-back" href="#labs"><ArrowLeft size={17}/> Back to labs</a>
}

function ShellDepth(){
  return <svg className="shell-depth" viewBox="0 0 1200 282">
    <defs>
      <linearGradient id="shell-wall" x1="0" y1="0" x2=".2" y2="1">
        <stop stopColor="#fff"/><stop offset=".06" stopColor="currentColor"/>
        <stop offset=".2" stopColor="#491d4d"/><stop offset=".32" stopColor="currentColor"/>
        <stop offset=".35" stopColor="#39103b"/><stop offset=".76" stopColor="#8c407e"/>
        <stop offset=".88" stopColor="currentColor"/><stop offset="1" stopColor="#370d38"/>
      </linearGradient>
      <linearGradient id="shell-floor" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="currentColor"/><stop offset=".48" stopColor="#140920"/>
        <stop offset=".94" stopColor="#3b162f"/><stop offset="1" stopColor="currentColor"/>
      </linearGradient>
      <radialGradient id="tape-glow">
        <stop stopColor="currentColor" stopOpacity=".52"/><stop offset=".48" stopColor="currentColor" stopOpacity=".12"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="983" cy="259" rx="210" ry="23" fill="url(#tape-glow)" opacity=".32"/>
    <ellipse cx="1108" cy="256" rx="49" ry="25" fill="url(#tape-glow)" opacity=".64"/>
    <ellipse cx="844" cy="262" rx="40" ry="18" fill="url(#tape-glow)" opacity=".53"/>
    <ellipse cx="975" cy="249" rx="155" ry="6" fill="#070610" opacity=".82"/>
    <g stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
      <path fill="url(#shell-floor)" d="M811 230L1125 218L1137 239Q1134 245 1124 245L831 250Q818 250 811 230Z"/>
      <path fill="url(#shell-wall)" d="M1136 11L1153 25Q1162 33 1160 46L1141 227Q1140 242 1125 245L1110 225Z"/>
      <path fill="none" d="M1144 20Q1156 30 1154 44L1135 225Q1133 239 1122 240L826 246"/>
      <path fill="none" stroke="#ffe4ff" opacity=".76" d="M1144 50l15 15M1132 164l14 12M1127 214l14 12M823 236l12 12M859 234l12 13M1057 229l15 16M1106 228l16 16"/>
      <path fill="#060411" d="M879 235l10 13 53-1-10-13zm80-2 12 13 76-1-14-13z"/>
    </g>
    <ellipse cx="855" cy="49" rx="86" ry="44" fill="url(#tape-glow)"/>
    <ellipse cx="1133" cy="26" rx="66" ry="42" fill="url(#tape-glow)"/>
  </svg>
}

function LabCover({lab}){
  const shine = useRef(null)
  function illuminate(event) {
    if(event.pointerType==='touch') return
    const matrix = shine.current.parentNode.getScreenCTM()
    if (!matrix) return
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    shine.current.style.transform = 'translateX('+point.x+'px)'
  }
  return <header className="lab-cover" onPointerMove={illuminate}>
    <div className="cover-title">
      <small>THE LAB &nbsp; / &nbsp; REBOOT01</small>
      <h1 data-wide={lab.name.length>5}>{lab.name}<span>.</span></h1>
      <a href={'#labs/'+lab.id+'/members'}>
        {lab.members.length} {lab.members.length===1?'member':'members'} <ArrowUpRight size={17}/>
      </a>
    </div>
    <div className="tape-scene" data-shell={lab.theme} aria-hidden="true">
      <ShellDepth/>
      <div className="cover-tape"><Cassette lab={lab} decorative/></div>
      <svg className="loose-tape" viewBox="0 0 1200 282">
        <defs>
          <linearGradient id="ribbon-light">
            <stop stopColor="#fff" stopOpacity="0"/><stop offset=".5" stopColor="#fff"/>
            <stop offset="1" stopColor="#fff" stopOpacity="0"/>
          </linearGradient>
          {/* Trace the foil in texture coordinates, keeping the loop open. */}
          <clipPath id="tape-shape">
            <path clipRule="evenodd" d="
              M3 131 C66 158 103 137 135 118
              C210 75 270 131 398 133
              Q393 128 391 115
              C374 65 466 -7 522 6
              C584 20 605 123 433 141
              C553 166 608 122 694 133
              C756 147 769 94 815 98
              C799 100 798 134 750 139
              C658 142 605 177 422 143
              Q416 143 410 142
              C279 149 207 96 154 114
              C116 129 97 166 3 131 Z
              M394 115 C397 66 508 -3 551 30
              C571 68 515 122 412 132
              Q395 130 394 115 Z"/>
          </clipPath>
          {['#ef7edd','#74ffdc','#a1ddff'].map((color,i)=>
            <radialGradient key={color} id={'tape-reflection-'+i}>
              <stop stopColor={color} stopOpacity=".2"/>
              <stop offset="1" stopColor={color} stopOpacity="0"/>
            </radialGradient>)}
        </defs>
        <path fill="#100918" d="M938 225Q936 215 953 215H970L969 225Z"/>
        <g className="tape-unwind">
          <g transform="translate(65 118) scale(1.105 1.02)">
            <ellipse cx="276" cy="146" rx="58" ry="13" fill="url(#tape-reflection-0)"/>
            <ellipse cx="550" cy="157" rx="50" ry="11" fill="url(#tape-reflection-1)"/>
            <ellipse cx="661" cy="149" rx="40" ry="12" fill="url(#tape-reflection-2)"/>
            <g clipPath="url(#tape-shape)">
              <image href={tapeStrip} width="820" height="164"/>
              <rect ref={shine} x="-70" width="140" height="164" fill="url(#ribbon-light)"/>
            </g>
          </g>
        </g>
        {[[349,61,.72],[409,180,.4],[740,160,.7],[784,57,.36]].map(([x,y,k])=>
          <path className="tape-star" key={x} transform={'translate('+x+' '+y+') scale('+k+')'} fill="white" d="M0 -18Q1 -1 15 0Q1 1 0 18Q-1 1 -15 0Q-1 -1 0 -18"/>)}
      </svg>
    </div>
  </header>
}

function LabSpace({lab,onEdit,page}) {
  const {isAdmin} = useAuth()
  const path = '#labs/'+lab.id
  const roster = page===path+'/members'
  const meeting = page.match(/\/calendar\/(\d{1,13})\/(\d+)$/)
  const calendar = page===path+'/calendar' || !!meeting
  const deadlines = useLabData(lab.id,calendar && 'lab-posts')
  const showMap = page.endsWith('/map')
  const review = isAdmin && page.endsWith('/review')
  const task = Number(page.match(/\/tasks\/(\d+)$/)?.[1])
  const count = useLabData(lab.id,isAdmin && 'review-count')
  const [search,setSearch] = useState('')
  const term = search.trim().replace(/^@/,'').toLowerCase()
  const members = lab.members.filter(login=>login.toLowerCase().includes(term))
  return <section className="lab-space" data-theme={lab.theme}>
    <div className="lab-tools">
      <BackToLabs/>
      <nav className="lab-tabs" aria-label="Lab sections">
        <a href={path} aria-current={page===path || task?'page':undefined}><Radio size={18}/>Stream</a>
        <a href={path+'/map'} aria-current={showMap?'page':undefined}><Star size={17}/>Project map</a>
        <a href={path+'/members'} aria-current={roster?'page':undefined}><UsersRound size={17}/>Members <span>{lab.members.length}</span></a>
        <a href={path+'/calendar'} aria-current={calendar?'page':undefined}><CalendarDays size={17}/>Calendar</a>
        {isAdmin && <a href={path+'/review'} aria-current={review?'page':undefined}>
          <ClipboardCheck size={17}/>Review
          {count.data!==null && <span className="pending-count" aria-live="polite" aria-label={count.data+' awaiting review'}>{count.data}</span>}
        </a>}
      </nav>
      {isAdmin && <ManageLab lab={lab} onEdit={onEdit}/>}
    </div>
    <LabCover lab={lab}/>
    <div className="lab-workspace">
      {roster ? <section aria-label="Lab members">
        <div className="stream-tools">
          <h2>Members</h2>
          {!!lab.members.length && <label className="directory-search">
            <Search size={16}/>
            <input type="search" placeholder="Search members" aria-label="Search members"
              value={search} onChange={event=>setSearch(event.target.value)}/>
          </label>}
        </div>
        {members.length ? <StudentGrid logins={members} label="Lab members" profileBase={path+'/members/'}/> :
          <p role="status">{lab.members.length?'No matching members.':'No members yet.'}</p>}
      </section> : calendar ? <>
        {deadlines.error && <p role="alert">Task deadlines unavailable. Retrying automatically.</p>}
        <Calendar key={page} lab={lab} initialTime={Number(meeting?.[1])} meetingId={meeting?.[2]} tasks={deadlines.data || []}/>
      </> : showMap ? (lab.members.length ? <LabMap key={lab.revision} lab={lab}/> : <p>Add members to start the project map.</p>) :
        review || task ? <TaskWork key={page} lab={lab.id} task={task || ''} admin={isAdmin} onChange={count.reload}/> :
        <LabStream lab={lab} admin={isAdmin} onChange={count.reload}/>}
    </div>
  </section>
}

export default function Labs({page}) {
  const {isAdmin} = useAuth()
  const directory = useRef(null)
  const [labs,setLabs] = useState(null)
  const [editing,setEditing] = useState(null)
  const [notice,setNotice] = useState('')
  const [version,setVersion] = useState(0)
  useEffect(()=>{
    const controller = new AbortController()
    call('labs',undefined,controller.signal).then(setLabs).catch(()=>{
      if (!controller.signal.aborted) setLabs(false)
    })
    return ()=>controller.abort()
  },[version])
  const inLab = page.startsWith('#labs/')
  const current = inLab && labs && labs.find(lab=>'#labs/'+lab.id===page.replace(/\/(members|calendar(?:\/\d{1,13}\/\d+)?|map|review|tasks\/\d+)$/,''))
  const previousLab = useRef(null)
  useEffect(()=>{
    setEditing(null)
    if (inLab) {
      previousLab.current = page.split('/')[1]
    } else if (previousLab.current) {
      const id = previousLab.current
      previousLab.current = null
      const frame = requestAnimationFrame(()=>{
        const links = directory.current?.parentElement.querySelectorAll('.lab-entry > a') || []
        const link = Array.from(links).find(item=>item.hash==='#labs/'+id)
        if (link) {
          link.focus({preventScroll:true})
          link.scrollIntoView({block:'center',behavior:'instant'})
        } else {
          directory.current?.scrollIntoView({block:'start',behavior:'instant'})
        }
      })
      return ()=>cancelAnimationFrame(frame)
    }
  },[page,inLab])
  return <div className="student-access labs">
    {inLab && !current && <BackToLabs/>}
    {!inLab && <>
    <LabsIntro directory={directory}/>
    <div className="profile-title lab-directory" ref={directory} tabIndex={-1}>
      <h2>Labs<span>.</span></h2>
      {isAdmin && <button className="button button-primary" onClick={()=>setEditing(blank)}><Plus size={18}/> Create lab</button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    </>}
    {labs===null && <p role="status">Loading labs…</p>}
    {labs===false && <button className="button button-secondary" onClick={()=>{setLabs(null);setVersion(version+1)}}>Retry loading labs</button>}
    {inLab && labs && (current ? <LabSpace key={'lab-'+current.id} lab={current} onEdit={setEditing} page={page}/> :
      <p role="status">This lab is unavailable or you no longer have access.</p>)}
    {!inLab && labs && !labs.length && <div className="lab-empty" data-theme="orbit">
      <Cassette lab={{...blank,name:"The Lab"}}/>
      <div>
        <h2>{isAdmin?'Start your first lab':'No labs yet'}<span>.</span></h2>
        <p>{isAdmin?'Choose a design and bring students together from your roster.':'Your labs will appear here when an admin adds you.'}</p>
      </div>
    </div>}
    {!inLab && labs && labs.length>0 && <div className="lab-grid">
      {labs.map(lab=><div key={lab.id} className="lab-entry" data-theme={lab.theme}>
        <a href={'#labs/'+lab.id} aria-label={'Open lab '+lab.name+', '+lab.members.length+(lab.members.length===1?' member':' members')}><Cassette lab={lab}/></a>
        {isAdmin && <ManageLab lab={lab} onEdit={setEditing}/>}
      </div>)}
    </div>}
    {isAdmin && editing && <RosterDialog key={'edit-lab-'+(editing.id || 'create')} initial={editing} onClose={()=>setEditing(null)}
      onDeleted={()=>{
        setLabs(current=>current.filter(item=>item.id!==editing.id))
        setNotice(editing.name+' was deleted.')
        if (inLab) location.replace('#labs')
        setEditing(null)
      }}
      onSaved={()=>{setNotice('');setEditing(null);setVersion(version+1)}}/>}
  </div>
}

function useGroups(filter) {
  const [groups,setGroups] = useState(null)
  const [version,setVersion] = useState(0)
  useEffect(()=>{
    const controller = new AbortController()
    call('groups',undefined,controller.signal).then(setGroups).catch(()=>{
      if (!controller.signal.aborted) setGroups(false)
    })
    return ()=>controller.abort()
  },[version])
  const query = filter.trim().toLowerCase().replace(/^@/,'')
  const matches = groups && groups.filter(group=>group.name.toLowerCase().includes(query) ||
    group.members.some(login=>login.toLowerCase().includes(query)))
  function refresh() {
    setGroups(null)
    setVersion(v=>v+1)
  }
  let status = null
  if (groups===null) status = <p role="status">Loading groups…</p>
  else if (!groups) status = <button type="button" className="button button-secondary" onClick={refresh}>Retry loading groups</button>
  else if (groups.length && !matches.length) status = <p role="status">No matching groups.</p>
  return {groups,matches,status,refresh}
}

function GroupPicker({members,filter,add,saving}) {
  const {matches,status} = useGroups(filter)
  const selected = new Set(members)
  return <div className="directory-results group-options">
    {status || (matches.length===0 ? <p>No groups yet. <a href="#groups">Create a group ↗</a></p> : <>
      <p>Copies current members once. Later group edits won’t change this lab.</p>
      {matches.map(group=>{
        const extra = group.members.filter(login=>!selected.has(login))
        return <button key={group.id} type="button" className="directory-match"
          disabled={saving || !extra.length} onClick={()=>add([...members,...extra])}>
          <UsersRound size={20}/>
          <span>{group.name}<small>{group.members.length} students · {extra.length?'Add '+extra.length:group.members.length?'All added':'Empty'}</small></span>
          {extra.length?<Plus size={18}/>:group.members.length>0 && <Check size={18}/>}
        </button>
      })}
    </>)}
  </div>
}

export function Groups() {
  const [filter,setFilter] = useState('')
  const [editing,setEditing] = useState(null)
  const directory = useRef(null)
  const {matches,status,refresh} = useGroups(filter)
  function updated() {
    setEditing(null)
    setFilter('')
    refresh()
  }
  return <div className="student-access labs player-directory vinyl-groups">
    <VinylIntro directory={directory} editing={!!editing}/>
    <section className="lp-directory">
      <div ref={directory} className="profile-title" tabIndex={-1}>
        <h2>Groups<span>.</span></h2>
        <label className="directory-search roster-search">
          <Search size={18}/>
          <input type="search" placeholder="Search groups" aria-label="Search groups or username"
            value={filter} onChange={e=>setFilter(e.target.value)}/>
        </label>
        <button className="button button-primary" onClick={()=>setEditing({name:'',members:[]})}><Plus size={18}/> Create group</button>
      </div>
      {status || (matches.length===0 ? <div className="lab-empty" data-theme="orbit">
        <UsersRound size={68} color="var(--teal)"/>
        <div><h2>Your first group<span>.</span></h2><p>Choose students once, then add the whole group to any lab.</p></div>
      </div> : <div className="lab-grid">
        {matches.map(group=><GroupCard key={group.id} group={group} onEdit={setEditing}/>)}
      </div>)}
    </section>
    {editing && <RosterDialog key={editing.id || 'create'} group initial={editing} onClose={()=>setEditing(null)} onDeleted={updated} onSaved={updated}/>}
  </div>
}
