import React, {useEffect, useRef, useState} from 'react'
import {Crown, Search, X} from 'lucide-react'
import {useAuth} from './auth.jsx'
import {StudentAvatar} from './StudentAccess.jsx'
import {ProjectOrbit} from './ProjectMap.jsx'
import './lab-map.css'

async function request(lab, action, fields, signal) {
  const response = await fetch('/api/auth/lab-'+action,{
    method:'POST',headers:{'Content-Type':'application/json','X-Lab-Request':'1'},
    body:JSON.stringify({id:lab.id,revision:lab.revision,...fields}),
    signal:AbortSignal.any([AbortSignal.timeout(20000),...(signal?[signal]:[])])
  })
  if(!response.ok) throw new Error(({
    401:'Please sign in again.',
    403:'Only admins can choose winners.',
    404:'This lab is unavailable.',
    409:'The lab or winner changed. Reload the page before continuing.',
    422:'This member has no verified completion for this project.'
  })[response.status] || 'Couldn’t load project data. Try again.')
  if(response.status!==204) return response.json()
}

function WinnerDialog({lab,project,winner,onClose,onSave}) {
  const {isAdmin} = useAuth()
  const dialog = useRef(null)
  const [candidates,setCandidates] = useState(null)
  const [choice,setChoice] = useState(winner)
  const [search,setSearch] = useState('')
  const [error,setError] = useState('')
  const [saving,setSaving] = useState(false)
  useEffect(()=>{
    dialog.current.showModal()
    if(!isAdmin) return
    const controller = new AbortController()
    request(lab,'candidates',{project},controller.signal).then(setCandidates).catch(err=>{
      if(!controller.signal.aborted) setError(err.message)
    })
    return ()=>controller.abort()
  },[lab,project,isAdmin])

  async function save(){
    if(saving || choice===winner) return
    setSaving(true)
    setError('')
    try {
      await request(lab,'winner',{project,winner:choice,previous:winner})
      onSave(choice)
    } catch(err) {
      setError(err.message)
      setSaving(false)
    }
  }
  const term = search.trim().replace(/^@/,'').toLowerCase()
  const matches = candidates?.filter(name=>name.toLowerCase().includes(term))
  return <dialog className="access-dialog student-dialog winner-dialog" ref={dialog}
    aria-labelledby="award-title" onClose={onClose} onCancel={e=>{if(saving)e.preventDefault()}}
    onClick={e=>{if(e.target===dialog.current && !saving)dialog.current.close()}}>
    <div className="student-dialog-body">
      <button className="login-close" disabled={saving} aria-label="Close" onClick={()=>dialog.current.close()}><X/></button>
      <div className="award-label"><Crown size={18}/> Best project</div>
      <h2 id="award-title">{project}</h2>
      {winner ? <div className="award-holder"><StudentAvatar login={winner}/><strong>@{winner}</strong>
        {isAdmin && <button type="button" disabled={saving} onClick={()=>setChoice(choice===''?winner:'')}>{choice===''?'Undo':'Clear'}</button>}
      </div> : <p>No winner yet.</p>}
      {isAdmin && <>
        {!candidates && !error && <p role="status">Checking completions…</p>}
        {candidates?.length===0 && <p>No verified completions in this lab yet.</p>}
        {candidates?.length>0 && <>
          <h3>Completed by · {candidates.length}</h3>
          {candidates.length>5 && <label className="directory-search"><Search size={16}/>
            <input type="search" aria-label="Search finishers" placeholder="Search finishers" value={search}
              onChange={e=>setSearch(e.target.value)}/></label>}
          <div className="directory-results">
            {!matches.length && <p>No matching members.</p>}
            {matches.map(name=><button key={name} className="directory-match" disabled={saving}
              aria-pressed={choice===name} onClick={()=>setChoice(name)}>
              <StudentAvatar login={name}/><span>@{name}</span>{choice===name && <Crown size={18}/>}
            </button>)}
          </div>
        </>}
        {error && <p role="alert">{error}</p>}
        {(candidates?.length>0 || winner) && <button className="button button-primary" disabled={saving || choice===winner} onClick={save}>
          {saving?'Saving…':!choice && winner?'Remove winner':choice && choice!==winner?'Award @'+choice:'Choose winner'}
        </button>}
      </>}
    </div>
  </dialog>
}

export default function LabMap({lab}) {
  const {isAdmin} = useAuth()
  const [map,setMap] = useState(null)
  const [error,setError] = useState('')
  const [version,setVersion] = useState(0)
  const [project,setProject] = useState('')
  useEffect(()=>{
    const controller = new AbortController()
    if(project) return
    let loading = false
    async function sync(){
      if(loading || document.hidden) return
      loading = true
      try {
        const data = await request(lab,'map',{},controller.signal)
        if(!controller.signal.aborted) {setMap(data);setError('')}
      } catch(err) {
        if(!controller.signal.aborted) setError(err.message)
      } finally {loading=false}
    }
    sync()
    const timer = setInterval(sync,30000)
    document.addEventListener('visibilitychange',sync)
    return ()=>{
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange',sync)
    }
  },[lab,version,project])
  if(error) return <p role="alert">{error} <button className="text-link" onClick={()=>{setError('');setVersion(v=>v+1)}}>Retry</button></p>
  if(!map) return <p role="status">Loading project map…</p>
  const winner = name=>Object.hasOwn(map.winners,name) ? map.winners[name] : ''
  return <section className="shared-map" aria-label="Lab project winners">
    <ProjectOrbit branches={map.branches} focus={project} onSelect={setProject}
      state={name=>winner(name)?'winner':'open'}
      status={name=>winner(name)?'Winner @'+winner(name):'No winner yet'}
      renderWinner={name=>winner(name)?<i className="winner-photo" aria-hidden="true">
        <StudentAvatar key={winner(name)} login={winner(name)}/><Crown/></i>:null}
      center={<><strong>Best projects</strong><span>{isAdmin?'Select a star to choose a winner.':'Select a project to see its winner.'}</span></>}/>
    {project && <WinnerDialog lab={lab} project={project} winner={winner(project)} onClose={()=>setProject('')}
      onSave={login=>{
        setMap(prev=>({...prev,winners:{...prev.winners,[project]:login}}))
        setProject('')
      }}/>}
  </section>
}
