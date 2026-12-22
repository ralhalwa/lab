import React, {useEffect, useState} from 'react'
import {Mars, Venus, NonBinary, Rotate3D, ChevronRight} from 'lucide-react'
import {fetchPart} from './profileData.js'

function Barcode({login}) {
  const bytes = new TextEncoder().encode(login)
  const bits = Array.from(bytes,byte=>byte.toString(2).padStart(8,'0')).join('')
  const count = Math.max(72,bits.length)
  return <svg viewBox={`0 0 ${count*4} 40`} preserveAspectRatio="none" aria-hidden="true">
    {Array.from({length:count},(_,i)=>
      <rect key={i} x={4*i} width={bits[i%bits.length]==='1'?3:1} height="40" fill="currentColor"/>
    )}
  </svg>
}

function CardBack({login,student,cohort,open}) {
  const [joined,setJoined] = useState('')
  const [labs,setLabs] = useState(null)
  const [index,setIndex] = useState(0)
  const loaded = Boolean(joined) && Array.isArray(labs)
  useEffect(()=>{
    if (!open || loaded) return
    const controller = new AbortController()
    const {signal} = controller
    fetchPart('joined',signal,student).then(result=>{
      if (signal.aborted) return
      const date = new Date(result?.cohortStart || '')
      setJoined(Number.isNaN(date.getTime()) ? 'Unavailable' :
        date.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bahrain'}))
    })
    fetchPart('labs',signal).then(result=>{
      if (signal.aborted) return
      setLabs(Array.isArray(result) ? result.filter(lab=>lab.members.includes(login)).map(lab=>lab.name) : false)
      setIndex(0)
    })
    return ()=>controller.abort()
  },[login,student,open,loaded])
  return <div className="id-back" aria-hidden={!open}>
    <header><span>THE LAB / REBOOT01</span><strong>Student ID<span>.</span></strong></header>
    <dl>
      <div><dt>Joined Reboot01</dt><dd>{joined || 'Loading…'}</dd></div>
      <div><dt>Cohort</dt><dd>{cohort}</dd></div>
      <div className="id-labs"><dt>Lab</dt>
        <dd aria-live="polite">{labs===null?'Loading…':labs===false?'Unavailable':labs[index] || 'No lab assigned'}</dd>
        {labs?.length>1 && <button type="button" tabIndex={open?0:-1} aria-label="Show next lab" onClick={event=>{event.stopPropagation();setIndex((index+1)%labs.length)}}>
          {index+1}/{labs.length} <ChevronRight size={16}/>
        </button>}
      </div>
    </dl>
    <footer><Barcode login={login}/><span>@{login}</span></footer>
  </div>
}

export default function Portrait({user,photo,gender,cohort,pending,student}) {
  const name = [user.firstName,user.lastName].filter(Boolean).join(' ')
  const initials = name ? name.split(/\s+/).map(word=>word[0]).slice(0,2).join('') : user.login?.slice(0,2)
  const Icon = {male:Mars,female:Venus,other:NonBinary}[gender]
  const [failed,setFailed] = useState(null)
  const [open,setOpen] = useState(false)
  const cohortLabel = pending ? 'Loading cohort…' : cohort ? 'Cohort ' + cohort : 'Cohort unavailable'
  const front = <div className="poster-body" aria-hidden={open}>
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
      <span className="poster-tab">{cohortLabel}</span>
    </div>

  // In the Users preview the portrait is already a link to the profile.
  return <section className="portrait">
    <h2>Identity</h2>
    {student===undefined || !user.login ? front :
      <div className="id-flip" data-open={open} onClick={()=>setOpen(!open)}>
        <div className="id-faces">
          {front}
          <CardBack login={user.login} student={student} cohort={pending?'Loading…':cohort || 'Unavailable'} open={open}/>
        </div>
        <button type="button" className="id-turn" aria-label={open?'Show portrait':'Show student ID'}>
          <Rotate3D size={19}/>
        </button>
      </div>}
  </section>
}
