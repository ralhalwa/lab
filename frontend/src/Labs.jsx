import React, {useEffect, useRef, useState} from 'react'
import {ArrowUpRight, Check, Plus, Search, Trash2, X} from 'lucide-react'
import {useAuth} from './auth.jsx'
import {StudentAvatar} from './StudentAccess.jsx'
import './labs.css'

const themes = ['orbit','pulse','nova']
const blank = {name:'',theme:'orbit',members:[]}

async function call(action, body, signal) {
  const res = await fetch('/api/auth/'+action, {
    method:'POST', headers:{'X-Lab-Request':'1','Content-Type':'application/json'},
    body:JSON.stringify(body), signal:AbortSignal.any([AbortSignal.timeout(15000),...(signal?[signal]:[])])
  })
  if (!res.ok) throw new Error(({
    400:'Check the lab name and selected members.',
    401:'Please sign in again.',
    403:'Only admins can edit labs.',
    409:action==='delete-lab' ? 'This lab changed or was already deleted. Reload Labs to see the latest roster.' :
      'That name is taken or the lab changed. Check the name or reload the page.'
  })[res.status] || 'Labs couldn’t sync. Please try again.')
  if (res.status!==204) return res.json()
}

// Decorative bars derived from the lab ID stay the same when members change.
function Barcode({id}) {
  const bits = (id || 0).toString(2).padStart(16,'0')
  let x = 0
  const bars = [...bits].map((bit,i)=>{
    const width = bit==='1' ? 4 : i%3===0 ? 3 : 1
    const start = x
    x += width + (i%4===0 ? 3 : 2)
    return <rect key={i} x={start} width={width} height="20"/>
  })
  return <svg viewBox={`0 0 ${x} 20`} preserveAspectRatio="none" fill="currentColor">{bars}</svg>
}

function Ticket({lab,preview=false}) {
  const count = lab.members.length
  const name = lab.name.trim() || 'Your lab'
  const size = name.length<=9 ? 14 : name.length<=14 ? 9 : name.length<=28 ? 7 : 5
  return <span className="ticket-wrap" data-theme={lab.theme}>
    <span className="lab-ticket">
      <span className="ticket-main">
        <strong style={{fontSize:size+'cqw'}}>{name}</strong>
        <span>{count} {count===1?'member':'members'}{!preview && <ArrowUpRight aria-hidden="true"/>}</span>
      </span>
      <span className="ticket-stub" aria-hidden="true">
        <b style={{fontSize:Math.min(14,32/String(count).length)+'cqw'}}>{count}</b>
        <Barcode id={lab.id}/>
      </span>
    </span>
  </span>
}

function DeleteLab({lab,onDeleted}) {
  const confirmation = useRef(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function remove() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const {id,name,revision} = lab
      await call('delete-lab',{id,name,revision})
      onDeleted()
    } catch (err) {
      setError(err.name==='Error'?err.message:'Couldn’t confirm deletion. Reload Labs to check.')
      setBusy(false)
    }
  }
  return <>
    <button type="button" className="lab-remove" aria-haspopup="dialog"
      onClick={()=>{setError('');confirmation.current.showModal()}}>
      <Trash2 size={16}/> Delete lab
    </button>
    <dialog ref={confirmation} className="access-dialog student-dialog delete-dialog"
      aria-labelledby="delete-lab-title" aria-describedby="delete-lab-description"
      onCancel={event=>{if(busy) event.preventDefault()}}>
      <div className="student-dialog-body">
        <h2 id="delete-lab-title">Delete lab<span>?</span></h2>
        <Ticket lab={lab} preview/>
        <p id="delete-lab-description">Permanently delete <strong>{lab.name}</strong> and its roster? Students keep their accounts and access to other labs.</p>
        {error && <p role="alert">{error}</p>}
        <div className="delete-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={()=>confirmation.current.close()}>Cancel</button>
          <button type="button" className="button" disabled={busy} onClick={remove}>{busy?'Deleting…':'Delete lab'}</button>
        </div>
      </div>
    </dialog>
  </>
}

function LabDialog({initial,admin,onClose,onSaved,onDeleted}) {
  const dialog = useRef(null)
  const [lab,setLab] = useState(initial)
  const [students,setStudents] = useState(admin?null:initial.members)
  const [membersOnly,setMembersOnly] = useState(Boolean(initial.id && initial.members.length))
  const [filter,setFilter] = useState('')
  const [error,setError] = useState('')
  const [saving,setSaving] = useState(false)
  const [retry,setRetry] = useState(0)
  useEffect(()=>{
    dialog.current.showModal()
    if (!admin) return
    const controller = new AbortController()
    call('students',undefined,controller.signal).then(setStudents).catch(()=>{
      if (!controller.signal.aborted) setStudents(false)
    })
    return ()=>controller.abort()
  },[admin,retry])

  function toggle(login) {
    const members = lab.members.includes(login) ? lab.members.filter(m=>m!==login) : [...lab.members,login]
    setLab({...lab,members})
  }
  async function save(event) {
    event.preventDefault()
    if (saving || !students || !lab.name.trim()) return
    setSaving(true)
    setError('')
    try {
      await call('save-lab',lab)
      onSaved()
    } catch (err) {
      setError(err.name==='Error'?err.message:'Couldn’t confirm changes. Refresh to check.')
      setSaving(false)
    }
  }
  const results = students && (membersOnly ? lab.members : students).filter(login=>login.toLowerCase().includes(filter.trim().replace(/^@/,'').toLowerCase()))
  return <dialog ref={dialog} className="access-dialog student-dialog lab-dialog" aria-labelledby="lab-title"
    onCancel={e=>{if(saving)e.preventDefault()}} onClose={e=>{if(e.target===dialog.current)onClose()}}
    onClick={e=>{if(e.target===dialog.current && !saving)dialog.current.close()}}>
    <div className="student-dialog-body">
      <button className="login-close" aria-label="Close" disabled={saving} onClick={()=>dialog.current.close()}><X/></button>
      <h2 id="lab-title">{!admin?'Lab members':lab.id?'Manage lab':'Create lab'}<span>.</span></h2>
      <form className="access-columns" onSubmit={save}>
        <div>
          <Ticket lab={lab} preview/>
          {admin && <>
            <label className="lab-field">Lab name
              <input value={lab.name} required maxLength={48} placeholder="Name your lab" disabled={saving}
                onChange={e=>setLab({...lab,name:e.target.value})}/>
            </label>
            <div className="lab-themes" role="group" aria-label="Lab design">
              {themes.map(theme=><button key={theme} type="button" data-theme={theme} aria-pressed={lab.theme===theme}
                disabled={saving} onClick={()=>setLab({...lab,theme})}>{theme}</button>)}
            </div>
            {initial.id && !saving && <DeleteLab lab={initial} onDeleted={onDeleted}/>}
          </>}
        </div>
        <div className="lab-picker">
          {admin && <div className="lab-scope">
            <button type="button" aria-pressed={membersOnly} onClick={()=>setMembersOnly(true)}>Members ({lab.members.length})</button>
            <button type="button" aria-pressed={!membersOnly} onClick={()=>setMembersOnly(false)}>All students</button>
          </div>}
          <div className="directory-search"><Search size={17}/>
            <input type="search" aria-label="Search students" placeholder={membersOnly?'Search members':'Search students'}
              value={filter} onChange={e=>setFilter(e.target.value)}/>
          </div>
          <div className="directory-results">
            {students===null && <p>Loading students…</p>}
            {students===false && <button type="button" className="button button-secondary" onClick={()=>{setStudents(null);setRetry(retry+1)}}>Retry loading students</button>}
            {results && !results.length && <p>{membersOnly && !lab.members.length?'Choose All students to add members.':students.length?'No matches.':<>No students yet. <a href="#users">Add students ↗</a></>}</p>}
            {results && results.map(login=>{
              const content = <><StudentAvatar login={login}/><span>@{login}</span></>
              if (!admin) return <div className="directory-match" key={login}>{content}</div>
              const selected = lab.members.includes(login)
              return <button type="button" className="directory-match" aria-pressed={selected} disabled={saving}
                key={login} onClick={()=>toggle(login)}>{content}{selected?<Check size={18}/>:<Plus size={18}/>}</button>
            })}
          </div>
          {error && <p role="alert">{error}</p>}
          {admin && <button className="button button-primary" disabled={saving || !students || !lab.name.trim()}>
            {saving?'Saving…':lab.id?'Save changes':'Create lab'} <ArrowUpRight size={18}/>
          </button>}
        </div>
      </form>
    </div>
  </dialog>
}

export default function Labs() {
  const {isAdmin} = useAuth()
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
  return <div className="student-access labs">
    <div className="profile-title">
      <h1>Labs<span>.</span></h1>
      {isAdmin && <button className="button button-primary" onClick={()=>setEditing(blank)}><Plus size={18}/> Create lab</button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {labs===null && <p role="status">Loading labs…</p>}
    {labs===false && <button className="button button-secondary" onClick={()=>{setLabs(null);setVersion(version+1)}}>Retry loading labs</button>}
    {labs && !labs.length && <div className="lab-empty" data-theme="orbit">
      <Ticket lab={{...blank,name:"The Lab"}} preview/>
      <div>
        <h2>{isAdmin?'Start your first lab':'No labs yet'}<span>.</span></h2>
        <p>{isAdmin?'Choose a design and bring students together from your roster.':'Your labs will appear here when an admin adds you.'}</p>
      </div>
    </div>}
    {labs && labs.length>0 && <div className="lab-grid">
      {labs.map(lab=><button key={lab.id} aria-haspopup="dialog" onClick={()=>setEditing(lab)}><Ticket lab={lab}/></button>)}
    </div>}
    {editing && <LabDialog initial={editing} admin={isAdmin} onClose={()=>setEditing(null)}
      onDeleted={()=>{
        setLabs(current=>current.filter(item=>item.id!==editing.id))
        setNotice(editing.name+' was deleted.')
        setEditing(null)
      }}
      onSaved={()=>{setNotice('');setEditing(null);setVersion(version+1)}}/>}
  </div>
}
