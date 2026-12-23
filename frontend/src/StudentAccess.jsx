import React, {useEffect, useLayoutEffect, useRef, useState} from 'react'
import Portrait from './Portrait.jsx'
import {useAuth} from './auth.jsx'
import {fetchRebootAvatar, getCachedRebootAvatar} from './lib/rebootAvatars.ts'
import {ArrowUpRight, Plus, X, Trash2, Search, RotateCw} from 'lucide-react'

async function request(action,body,signal) {
  const response = await fetch('/api/auth/'+action, {
    method:'POST', headers:{'Content-Type':'application/json','X-Lab-Request':'1'},
    body:JSON.stringify(body), redirect:'error',
    signal:AbortSignal.any([AbortSignal.timeout(15000),...(signal ? [signal] : [])])
  })
  const messages = {
    400:'Check your search or selection.',
    401:'Please sign in again.',
    403:'Only admins can manage access.',
    404:'An account changed. Remove it and search again. No students were added.',
    409:'One of these students already has access. Refresh the list and try again.',
    502:'Reboot01 couldn’t verify the accounts. Please try again.'
  }
  if (action==='delete-student') {
    if (response.status===204) return
    if (response.status===404) throw new Error('Student not found. Refresh the student list.')
    if (response.status===409) throw new Error('Multiple students share this username. No one was deleted.')
  }
  if (!response.ok) throw new Error(messages[response.status] || 'Couldn’t update the student list.')
  return response.json()
}

export function StudentAvatar({login, initials}) {
  const {nextSync} = useAuth()
  const element = useRef(null)
  const [photo,setPhoto] = useState(() => getCachedRebootAvatar(login))

  useEffect(()=>{
    let active = true
    const load = async () => {
      const url = await fetchRebootAvatar(login)
      if (active) setPhoto(url)
    }
    setPhoto(getCachedRebootAvatar(login))
    const observer = new IntersectionObserver(entries=>{
      if (active && entries.some(entry=>entry.isIntersecting)) {
        observer.disconnect()
        load()
      }
    },{rootMargin:'80px'})
    observer.observe(element.current)
    return ()=>{active=false;observer.disconnect()}
  },[login,nextSync])

  return <span className="student-avatar" ref={element} aria-hidden="true">
    {photo ? <img src={photo} alt="" onError={()=>setPhoto(null)}/> : initials || login.slice(0,2)}
  </span>
}

function Match({student,onClick,remove,disabled,label}) {
  const name = [student.firstName,student.lastName].filter(Boolean).join(' ')
  const initials = name ? name.split(/\s+/).map(word=>word[0]).slice(0,2).join('') : student.login.slice(0,2)
  return <button type="button" className="directory-match" disabled={disabled} onClick={onClick}>
    <StudentAvatar key={student.login} login={student.login} initials={initials}/>
    <span>{name && <strong>{name}</strong>}<small>@{student.login}</small></span>
    {label ? <small>{label}</small> : remove ? <X aria-label="Remove" size={18}/> : <Plus aria-label="Select" size={18}/>}
  </button>
}

function StudentCard({login,origin,onClose}) {
  const dialog = useRef(null)
  const [photo,setPhoto] = useState(()=>getCachedRebootAvatar(login))
  const [card,setCard] = useState(null)
  useLayoutEffect(()=>{
    const panel = dialog.current
    panel.showModal()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !panel.animate) return

    const bounds = panel.getBoundingClientRect()
    const x = origin.left + origin.width / 2 - bounds.left - bounds.width / 2
    const y = origin.top + origin.height / 2 - bounds.top - bounds.height / 2
    const side = x < 0 ? -1 : 1
    const turn = panel.animate([
      {
        transform:`translate(${x}px,${y}px) perspective(1100px) rotateY(${side*78}deg) rotateZ(${side*9}deg) scale(.22)`,
        opacity:0, easing:'cubic-bezier(.22,.72,.25,1)'
      },
      {
        offset:.72, opacity:1,
        transform:`translate(0,0) perspective(1100px) rotateY(${-side*5}deg) rotateZ(${-side}deg) scale(1.015)`,
        easing:'ease-out'
      },
      {transform:'translate(0,0) perspective(1100px) rotateY(0deg) rotateZ(0deg) scale(1)',opacity:1}
    ], 540)
    return ()=>turn.cancel()
  },[origin])

  useEffect(()=>{
    const controller = new AbortController()
    const {signal} = controller
    fetchRebootAvatar(login).then(url=>{if (!signal.aborted) setPhoto(url)})
    request('student-card',{identifier:login},signal)
      .then(data=>{if (!signal.aborted) setCard(data)})
      .catch(()=>{if (!signal.aborted) setCard(false)})
    return ()=>controller.abort()
  },[login])

  return <dialog className="student-identity" ref={dialog} aria-label={'Identity of @'+login}
    onClose={onClose} onClick={e=>{if (e.target===dialog.current) dialog.current.close()}}>
    <div>
      <button className="login-close" aria-label="Close" onClick={()=>dialog.current.close()}><X/></button>
      <a className="identity-link" href={'#users/'+encodeURIComponent(login)}>
      <Portrait user={{login,firstName:card?.firstName,lastName:card?.lastName}}
        photo={photo} gender={card?.gender} cohort={card?.cohort} pending={card===null}/>
      <span>View profile <ArrowUpRight size={17}/></span>
      </a>
      {card===false && <p role="status">Couldn’t load student details. Close and try again.</p>}
    </div>
  </dialog>
}

export default function StudentAccess() {
  const dialog = useRef(null)
  const removeDialog = useRef(null)
  const [removing,setRemoving] = useState('')
  const [success,setSuccess] = useState('')
  const [input,setInput] = useState('')
  const [matches,setMatches] = useState([])
  const [selected,setSelected] = useState([])
  const [names,setNames] = useState(null)
  const [filter,setFilter] = useState('')
  const term = filter.trim().replace(/^@/,'').toLowerCase()
  const visible = names && names.filter(login=>login.toLowerCase().includes(term))
  const [notice,setNotice] = useState('')
  const [saving,setSaving] = useState(false)
  const [attempt,setAttempt] = useState(0)
  const query = input.trim().replace(/^@/,'')
  const ready = query.length>=2
  useEffect(()=>{
    const controller = new AbortController()
    request('students',undefined,controller.signal)
      .then(list=>{
        if (controller.signal.aborted) return
        setNames(list)
        setSelected(prev=>prev.filter(item=>!list.includes(item.login)))
      })
      .catch(()=>{if (!controller.signal.aborted) setNames(false)})
    return ()=>controller.abort()
  },[attempt])
  useEffect(()=>{
    if (!ready) return
    const controller = new AbortController()
    const timer = setTimeout(async ()=>{
      try {
        const results = await request('search-students',{identifier:query},controller.signal)
        if (!controller.signal.aborted) setMatches(results)
      } catch (err) {
        if (!controller.signal.aborted) setMatches(err.constructor === Error ? err.message : 'Search failed. Try again.')
      }
    },300)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[query,ready])
  async function add() {
    if (!selected.length || saving || !names) return
    setSaving(true)
    setNotice('')
    try {
      const added = await request('add-student',{selected:selected.map(({id,login})=>({id,login}))})
      setNames(previous=>[...previous,...added].sort((a,b)=>a.localeCompare(b)))
      dialog.current.close()
      setFilter('')
      setSuccess('Access granted to '+added.map(name=>'@'+name).join(', ')+'.')
      setSelected([])
      setInput('')
      setMatches([])
    } catch (err) {
      setNotice(err.constructor === Error ? err.message : 'Couldn’t confirm access. Refresh the list.')
    } finally {setSaving(false)}
  }
  async function removeStudent() {
    if (!removing || saving) return
    setSaving(true)
    setNotice('')
    try {
      await request('delete-student',{identifier:removing})
      setNames(list=>list.filter(login=>login!==removing))
      setSuccess('@'+removing+' was removed from The Lab.')
      removeDialog.current?.close()
    } catch (err) {
      setNotice(err.constructor===Error ? err.message : 'Couldn’t confirm deletion. Refresh the list.')
    } finally {setSaving(false)}
  }
  return <div className="student-access">
    <div className="profile-title">
      <h1>Students<span>.</span></h1>
      <label className="directory-search roster-search">
        <Search size={18} aria-hidden="true"/>
        <input type="search" placeholder="Search students" aria-label="Search students by username"
          autoCapitalize="none" spellCheck={false} value={filter}
          onChange={e=>{setFilter(e.target.value);setSuccess('')}}/>
      </label>
      <button className="button button-primary" aria-haspopup="dialog" onClick={()=>{
        setSuccess('')
        dialog.current.showModal()
        dialog.current.querySelector('#find-student').focus()
      }}><Plus size={18}/> Add student</button>
    </div>
    <dialog className="access-dialog student-dialog delete-dialog" ref={removeDialog}
      aria-labelledby="delete-title" aria-describedby="delete-description"
      onCancel={e=>{if (saving) e.preventDefault()}}
      onClose={()=>{setRemoving('');setNotice('')}}>
      <div className="student-dialog-body">
        <h2 id="delete-title">Delete student<span>?</span></h2>
        <p id="delete-description">Remove <strong>@{removing}</strong> from The Lab and all lab rosters? This ends their student sessions and revokes student access. Their Reboot01 account and progress stay intact.</p>
        {notice && <p role="alert">{notice}</p>}
        <div className="delete-actions">
          <button className="button button-secondary" disabled={saving} onClick={()=>removeDialog.current.close()}>Cancel</button>
          <button className="button" disabled={saving} onClick={removeStudent}>{saving?'Deleting…':'Delete student'}</button>
        </div>
      </div>
    </dialog>
    <dialog className="access-dialog student-dialog" ref={dialog} aria-labelledby="student-dialog-title"
      onCancel={e=>{if (saving) e.preventDefault()}}
      onClose={()=>{setInput('');setMatches([]);setSelected([]);setNotice('')}}
      onClick={e=>{if (e.target===dialog.current && !saving) dialog.current.close()}}>
      <div className="student-dialog-body">
      <button className="login-close" disabled={saving} aria-label="Close" onClick={()=>dialog.current.close()}><X/></button>
      <h2 id="student-dialog-title">Add student<span>.</span></h2>
      <div className="access-columns">
      <section>
        <h3><label htmlFor="find-student">Find students</label></h3>
        <div className="directory-search"><Search size={18}/>
          <input id="find-student" type="search" value={input} placeholder="Username or email"
            autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={320}
            onChange={e=>{
              const value=e.target.value
              if (value.trim().replace(/^@/,'')!==query) setMatches(null)
              setInput(value)
            }}/>
        </div>
        <p role="status">{!ready ? 'Type at least two characters to search Reboot01.' :
          !matches ? 'Searching…' : typeof matches==='string' ? matches :
          matches.length ? 'Select a match to review before adding.' : 'No matching accounts.'}</p>
        <div className="directory-results">
          {ready && Array.isArray(matches) && matches.map(student=>{
            const label = names && names.includes(student.login) ? 'Has access' :
              selected.some(item=>item.id===student.id) ? 'Selected' : ''
            return <Match key={student.id} student={student} label={label}
              disabled={saving || !!label || selected.length>=25 || !names}
              onClick={()=>{setSelected(prev=>[...prev,student]);setNotice('')}}/>
          })}
        </div>
      </section>
      <section>
        <h3>Ready to add · {selected.length}</h3>
        {!selected.length && <p>Choose students from the search results. Access starts when you confirm.</p>}
        <div className="directory-results">
          {selected.map(student=><Match key={student.id} student={student} remove disabled={saving}
            onClick={()=>{setSelected(prev=>prev.filter(item=>item.id!==student.id));setNotice('')}}/>)}
        </div>
        {selected.length>=25 && <p>Up to 25 students per batch.</p>}
        <button type="button" className="button button-primary" disabled={!selected.length || saving || !names} onClick={add}>
          {saving ? 'Adding…' : selected.length>1 ? 'Add '+selected.length+' students' : 'Add student'}
        </button>
        <p role="status">{notice}</p>
        {names===false && <button className="button button-secondary" onClick={()=>setAttempt(attempt+1)}>Retry loading students</button>}
      </section>
      </div>
      </div>
    </dialog>
    <div role="status">
      {success && <p>{success}</p>}
      {names === null && <p>Loading students…</p>}
      {names === false && <p>Couldn’t load students. <button className="text-link" onClick={()=>{
        setNames(null)
        setAttempt(attempt+1)
      }}><RotateCw size={15}/> Retry</button></p>}
      {names && !names.length && <p>Add your first student to get started.</p>}
      {names?.length > 0 && !visible.length && <p>No matching students. Try another username.</p>}
    </div>
    {visible && <StudentGrid logins={visible} label="Students" onRemove={login=>{
      setSuccess('')
      setNotice('')
      setRemoving(login)
      removeDialog.current.showModal()
    }}/>}
  </div>
}

export function StudentGrid({logins,label,onRemove}) {
  const {user,isAdmin} = useAuth()
  const [activeCard,setActiveCard] = useState(null)
  return <>
    {activeCard && <StudentCard {...activeCard} onClose={()=>setActiveCard(null)}/>}
    <ul className="student-grid" aria-label={label}>
      {logins.map(login=>{
        const own = login===user.login
        const href = own ? '#app' : isAdmin ? '#users/'+encodeURIComponent(login) : null
        const avatar = <StudentAvatar login={login}/>
        const caption = <>
          <span className="poster-tab">{own ? 'You' : 'Student'}</span>
          <strong><span>@</span>{login}</strong>
        </>
        return <li key={login}>
          <div className="poster-body student-pass">
            {isAdmin && !own ?
              <button className="pass-photo" aria-haspopup="dialog" aria-label={'View identity of @'+login}
                onClick={event=>setActiveCard({login,origin:event.currentTarget.getBoundingClientRect()})}>
                {avatar}
              </button> : avatar}
            {href ? <a className="pass-label" href={href} aria-label={'Open profile of @'+login}>{caption}</a>
              : <div className="pass-label">{caption}</div>}
            <div className="pass-stub">
              <span aria-hidden="true">Reboot01</span>
              {isAdmin && onRemove && <button type="button" aria-label={'Delete @'+login} title="Delete student"
                aria-haspopup="dialog" onClick={()=>onRemove(login)}><Trash2 size={16}/></button>}
            </div>
          </div>
        </li>
      })}
    </ul>
  </>
}
