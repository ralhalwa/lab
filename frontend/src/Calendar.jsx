import React, {useEffect, useRef, useState} from 'react'
import {CalendarDays, Check, ChevronLeft, ChevronRight, Clock, MapPin, Pencil, Plus, Trash2} from 'lucide-react'
import {StudentAvatar} from './StudentAvatar.jsx'
import {fetchPart} from './profileData.js'
import './calendar.css'

const week = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
const timeLabel = date => date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
const dayLabel = date => date.toLocaleDateString('en-US',{weekday:'short',month:'long',day:'numeric'})

function monthDays(year,month) {
  const offset = new Date(year,month,1).getDay()
  const count = new Date(year,month+1,0).getDate()
  return Array.from({length:Math.ceil((offset+count)/7)*7},(_,i)=>
    i>=offset && i<offset+count ? i-offset+1 : null)
}

async function changeMeeting(action,body) {
  const response = await fetch('/api/auth/'+action,{
    method:'POST',headers:{'X-Lab-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
  })
  if(!response.ok) throw new Error('Meeting change failed')
  return response.json()
}

function EventEditor({date,event,labs,onClose,onSave}) {
  const dialog = useRef(null)
  const [labId,setLabId] = useState(event?.labId || 0)
  const [busy,setBusy] = useState(false)
  const lab = labs.find(item=>item.id===labId)
  const members = [...new Set(labs.flatMap(item=>item.members))].sort()
  const [people,setPeople] = useState(event?.people || [])
  const [search,setSearch] = useState('')
  const [error,setError] = useState('')
  useEffect(()=>{dialog.current.showModal()},[])
  async function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const {title,start,end,location,note} = Object.fromEntries(form)
    if(end && end<=start) return setError('Choose an end time after the start.')
    const at = new Date(date)
    const [hour,minute] = start.split(':').map(Number)
    at.setHours(hour,minute,0,0)
    const finish = new Date(at)
    if(end) finish.setHours(...end.split(':').map(Number),0,0)
    setBusy(true)
    try {
      const fields = {title:title.trim(),at:at.getTime(),location:location.trim(),note:note.trim()}
      await onSave(labId
        ? {...fields,labId,id:event?.id,revision:event?.revision,endAt:end?finish.getTime():0}
        : {...fields,id:event?.id || crypto.randomUUID(),end,people})
    } catch {
      setError(labId?'Couldn’t save the meeting. Refresh to check lab access and changes.':'Couldn’t save on this device.')
      setBusy(false)
    }
  }
  const choices = [...new Set([...(event?.people || []),...members])]
  const matches = choices.filter(login=>login.toLowerCase().includes(search.trim().replace(/^@/,'').toLowerCase()))
  return <dialog className="event-editor" ref={dialog} onCancel={e=>busy?e.preventDefault():onClose()} aria-label={event?'Edit event':'Add event'}>
    <form onSubmit={submit}>
      <h2>{dayLabel(date)}</h2>
      <label>Calendar
        <select value={labId} disabled={!!event || busy} onChange={e=>setLabId(Number(e.target.value))}>
          <option value="0">Personal · Only me</option>
          {labs.map(item=><option key={item.id} value={item.id}>{item.name} · {item.members.length} members</option>)}
          {labId>0 && !lab && <option value={labId}>Lab unavailable</option>}
        </select>
      </label>
      <label>Event<input name="title" required pattern=".*\S.*" maxLength={40} defaultValue={event?.title} placeholder="Project audit"/></label>
      <div className="event-times">
        <label>Start<input name="start" type="time" required defaultValue={event?timeLabel(event.at):'10:00'}/></label>
        <label>End<input name="end" type="time" defaultValue={event?.end}/></label>
      </div>
      <label>Location<input name="location" maxLength={60} defaultValue={event?.location} placeholder="Room B204"/></label>
      <label>Notes<input name="note" maxLength={140} defaultValue={event?.note} placeholder="Bring your repo and demo."/></label>
      {lab && <section className="event-members">
        <h3>{lab.name} <span>{lab.members.length} members</span></h3>
        <div className="ticket-people">
          {lab.members.slice(0,5).map(login=><span key={login} title={'@'+login}><StudentAvatar login={login}/></span>)}
          {lab.members.length>5 && <small>+{lab.members.length-5}</small>}
        </div>
      </section>}
      {!labId && choices.length>0 && <section className="event-members" aria-label="Lab members">
        <h3>Lab members <span aria-live="polite">{people.length} selected</span></h3>
        {choices.length>5 && <input type="search" aria-label="Search lab members" placeholder="Search by username"
          value={search} onChange={e=>setSearch(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter') e.preventDefault()}}/>}
        <div className="event-avatars">
          {matches.map(login=>{
            const picked = people.includes(login)
            return <button key={login} type="button" aria-pressed={picked} title={'@'+login}
              onClick={()=>setPeople(picked?people.filter(name=>name!==login):[...people,login])}>
              <span className="event-photo">
                <StudentAvatar login={login}/>
                {picked && <Check aria-hidden="true" strokeWidth={3}/>}
              </span>
              <span className="event-login">@{login}</span>
            </button>
          })}
          {!matches.length && <small role="status">No matching members</small>}
        </div>
      </section>}
      <small>{labId?'Shared with everyone in this lab and visible to admins.':'Saved in this browser only. Members won’t receive invitations.'}</small>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button disabled={busy || (labId>0 && !lab)} className="cal-primary">{busy?'Saving…':labId?'Save meeting':'Save event'}</button></footer>
    </form>
  </dialog>
}

function Ticket({date,entries,index,onIndex,onEdit,onDelete}) {
  const event = entries[index]
  return <aside className="ticket-slot" aria-label="Day details">
    <article className="day-ticket">
      <header aria-hidden="true">
        <strong>{date.getDate()}</strong>
        <svg viewBox="0 0 100 100"><path d="M50 0Q55 45 100 50Q55 55 50 100Q45 55 0 50Q45 45 50 0"/></svg>
      </header>
      <div className="ticket-body">
        <div aria-live="polite">
          {event?.labId && <small className="ticket-lab">{event.labName}</small>}
          <h2>{event?.title || 'No events yet'}</h2>
          <p><CalendarDays/>{dayLabel(date)}</p>
          {event && <p><Clock/>{timeLabel(event.at)}{event.end && ' – '+event.end}</p>}
          {event?.location && <p><MapPin/>{event.location}</p>}
          {!!event?.people?.length && <div className="ticket-people">
            {event.people.slice(0,4).map(login=><span key={login} title={'@'+login} aria-label={'@'+login}><StudentAvatar login={login}/></span>)}
            {event.people.length>4 && <small title={event.people.slice(4).join(', ')}>+{event.people.length-4}</small>}
          </div>}
          {event?.note && <em>{event.note}</em>}
          {event?.earned && <em>+{event.earned.toLocaleString()} XP earned</em>}
        </div>
        <footer>
          {event?.id && (!event.labId || event.canEdit) ? <>
            <button onClick={()=>onEdit(event)}><Pencil/> Edit event</button>
            <button aria-label="Delete event" onClick={()=>onDelete(event)}><Trash2/></button>
          </> : <button onClick={()=>onEdit(null)}><Plus/> Add event</button>}
          {entries.length>1 && <div>
            <button aria-label="Previous event" onClick={()=>onIndex((index+entries.length-1)%entries.length)}><ChevronLeft/></button>
            {index+1}/{entries.length}
            <button aria-label="Next event" onClick={()=>onIndex((index+1)%entries.length)}><ChevronRight/></button>
          </div>}
        </footer>
        <div className="ticket-bars" aria-hidden="true"/>
      </div>
    </article>
  </aside>
}

export default function Calendar({account,history=[]}) {
  const [date,select] = useState(()=>new Date())
  const [selected,setSelected] = useState(null)
  const [editor,setEditor] = useState(undefined)
  const [error,setError] = useState(false)
  const slot = useRef(null)
  const [labs,setLabs] = useState([])
  const [shared,setShared] = useState([])
  const [syncError,setSyncError] = useState(false)
  const generation = useRef(0)
  useEffect(()=>{
    const controller = new AbortController()
    async function refresh() {
      if(document.hidden) return
      const request = ++generation.current
      const [rosters,meetings] = await Promise.all(['labs','lab-events'].map(part=>fetchPart(part,controller.signal)))
      if(controller.signal.aborted || request!==generation.current) return
      const ok = Array.isArray(rosters) && Array.isArray(meetings)
      setSyncError(!ok)
      setLabs(ok?rosters:[])
      setShared(ok?meetings:[])
    }
    refresh()
    const timer = setInterval(refresh,30000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[account])
  const storageKey = 'lab-calendar-'+account
  const [events,setEvents] = useState(()=>{
    try { return JSON.parse(localStorage.getItem(storageKey)) || [] }
    catch { return [] }
  })
  const year = date.getFullYear(), month = date.getMonth()
  const today = new Date().toDateString()
  const byDay = new Map()
  function include(item) {
    const at = new Date(item.at)
    if(at.getFullYear()!==year || at.getMonth()!==month) return
    const day = at.getDate()
    if(!byDay.has(day)) byDay.set(day,[])
    byDay.get(day).push({...item,at})
  }
  history.forEach((row,i)=>{
    if(row.earned>0) include({key:'xp-'+i,at:row.createdAt,title:row.name,earned:row.earned})
  })
  events.forEach(event=>include({...event,key:event.id}))
  const roster = new Map(labs.map(lab=>[lab.id,lab]))
  shared.forEach(event=>{
    const lab = roster.get(event.labId)
    if(lab) include({...event,key:'lab-'+event.id,labName:lab.name,people:lab.members,
      end:event.endAt?timeLabel(new Date(event.endAt)):''})
  })
  byDay.forEach(items=>items.sort((a,b)=>a.at-b.at))
  const entries = byDay.get(date.getDate()) || []
  const index = Math.max(0,entries.findIndex(item=>item.key===selected))
  function choose(next,reveal=false) {
    select(next)
    setSelected(null)
    if(reveal && matchMedia('(max-width: 900px)').matches) {
      requestAnimationFrame(()=>slot.current?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}))
    }
  }
  function save(next) {
    try { localStorage.setItem(storageKey,JSON.stringify(next)) }
    catch { setError(true); return false }
    setError(false)
    setEvents(next)
    return true
  }
  async function upsert(item) {
    if(item.labId) {
      const saved = await changeMeeting('save-lab-event',item)
      generation.current++
      setShared(old=>[...old.filter(event=>event.id!==saved.id),saved])
      setSelected('lab-'+saved.id)
    } else {
      if(!save([...events.filter(event=>event.id!==item.id),item])) throw new Error('Storage failed')
      setSelected(item.id)
    }
    setError(false)
    setEditor(undefined)
  }
  async function remove({id,labId,revision}) {
    if(labId) {
      if(!window.confirm('Delete this meeting from everyone’s calendar in this lab?')) return
      try {
        await changeMeeting('delete-lab-event',{id,labId,revision})
        generation.current++
        setShared(old=>old.filter(event=>event.id!==id))
        setError(false)
      } catch { setError(true); return }
    } else if(!save(events.filter(event=>event.id!==id))) return
    setSelected(null)
  }
  return <section className="calendar">
    <div>
      <div className="calendar-tools">
        <h1 aria-live="polite">{date.toLocaleDateString('en-US',{month:'long',year:'numeric'})}<span>.</span></h1>
        <button aria-label="Previous month" onClick={()=>choose(new Date(year,month-1,1))}><ChevronLeft/></button>
        <button aria-label="Next month" onClick={()=>choose(new Date(year,month+1,1))}><ChevronRight/></button>
        <button onClick={()=>choose(new Date())}>Today</button>
        <button className="cal-primary" onClick={()=>setEditor(null)}><Plus/> Add event</button>
      </div>
      {syncError && <p role="alert">Lab meetings unavailable. Retrying automatically.</p>}
      <div className="month-grid">
        {week.map(label=><b key={label}>{label}</b>)}
        {monthDays(year,month).map((day,i)=>{
          if(!day) return <div key={i}/>
          const items = byDay.get(day) || []
          const dayDate = new Date(year,month,day)
          const active = day===date.getDate()
          const item = items[active?index:0]
          return <button key={i} aria-pressed={active} aria-current={dayDate.toDateString()===today?'date':undefined}
            aria-label={dayDate.toDateString()+', '+items.length+' events'+(item?', '+item.title:'')} onClick={()=>choose(dayDate,true)}>
            <span>{day}</span>
            {items.length===1 && <em data-color={item.earned?'mint':['purple','blue','pink'][day%3]}>{item.title}</em>}
            {items.length>1 && <>
              <small>+{items.length-1}</small>
              <span className="event-dots" aria-hidden="true">
                {items.map(entry=><i key={entry.key}/>)}
              </span>
            </>}
          </button>
        })}
      </div>
    </div>
    <div ref={slot} className="calendar-detail">
      <Ticket date={date} entries={entries} index={index} onIndex={i=>setSelected(entries[i].key)}
        onEdit={setEditor}
        onDelete={remove}/>
      {error && <p role="alert">Couldn’t save changes. Refresh and try again.</p>}
    </div>
    {editor!==undefined && <EventEditor labs={labs} date={date} event={editor} onClose={()=>setEditor(undefined)} onSave={upsert}/>}
  </section>
}
