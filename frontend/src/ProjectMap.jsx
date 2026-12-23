import React, {useState} from 'react'
import './project-map.css'

const awardDate = new Intl.DateTimeFormat('en-GB', {
  day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Bahrain'
})

// Layout slots follow the clockwise order of the module graph.
const slots = [
  {edge:'top', color:'#78f3d9', start:-136, end:-44, heading:[-143,-37]},
  {edge:'right', color:'#91dfff', start:-11, end:58, heading:[78,-18]},
  {edge:'left', color:'#c4a5ff', start:112, end:191, heading:[198,102]}
]

function point(angle,radius) {
  const radians = angle*Math.PI/180
  return [600+radius*Math.cos(radians),480+radius*Math.sin(radians)]
}

function arc(start,end,radius) {
  return `M${point(start,radius)} A${radius} ${radius} 0 0 ${end>start?1:0} ${point(end,radius)}`
}

function Star() {
  return <svg viewBox="-20 -20 40 40" aria-hidden="true">
    <path fill="currentColor" d="M0 -18 5 -6 18 -5 8 4 11 17 0 10 -11 17 -8 4 -18 -5 -5 -6Z"/>
    <path fill="white" opacity=".36" d="M0 -18 0 0 -5 -6ZM0 0 18 -5 8 4ZM0 0 -11 17 0 10Z"/>
  </svg>
}

export default function ProjectMap({curriculum,loading,history,project,projects}) {
  const [selected,setSelected] = useState(null)
  if (!curriculum?.length) return <p role="status" className="profile-warning">
    {loading ? 'Loading project map…' : 'Project map unavailable. Try Refresh.'}
  </p>
  const branches = curriculum
  const current = project?.name?.toLowerCase()
  const earned = new Map()
  const dates = new Map()
  for (const row of history ?? []) {
    const key = row.name.toLowerCase()
    // History is chronological. Keep the first positive award for each project.
    const timestamp = Date.parse(row.createdAt)
    if (row.earned > 0 && !dates.has(key) && Number.isFinite(timestamp)) {
      dates.set(key, awardDate.format(timestamp))
    }
    earned.set(key,(earned.get(key) ?? 0)+row.earned)
  }
  function state(name) {
    const result = projects?.[name] ?? (name === current ? project.status : null)
    if (result === 'passed' || earned.get(name) > 0) return 'completed'
    if (['failed','cancelled','canceled','expired'].includes(result)) return 'attempted'
    if (['finished','done'].includes(result)) return 'completed'
    if (name === current) return 'current'
    if (result) return 'started'
    return projects ? 'unstarted' : 'unknown'
  }
  const labels = {completed:'Completed', current:'Current project', started:'Started',
    attempted:'Attempted', unstarted:'Not started', unknown:'Progress unavailable'}
  const focus = selected ?? (branches.some(b=>b.names.includes(current)) ? current : null)
  const status = name => [
    labels[state(name)],
    state(name) === 'completed' && dates.get(name)
  ].filter(Boolean).join(' · ')

  const counted = branches.map(branch => ({
    ...branch, done:branch.names.filter(name=>state(name)==='completed').length
  }))
  const total = counted.reduce((sum,b)=>sum+b.names.length,0)
  const done = counted.reduce((sum,b)=>sum+b.done,0)
  const known = Boolean(projects) || Array.isArray(history) || done > 0
  return <section className="profile-layout map-section" aria-labelledby="map-title">
    <div className="map-summary">
      <h2 id="map-title">Project map</h2>
      <div className="map-score">
        <strong>{known ? done : '—'}</strong> / {total} projects completed
      </div>
      {counted.map(({title,names,done,color})=>
        <div className="branch-count" key={title} style={{'--branch':color}}>
          <div>{title}<span>{known ? done : '—'} / {names.length}</span></div>
          <div className="branch-segments" aria-hidden="true">
            {names.map(name=><i key={name} data-state={state(name)}/>)}
          </div>
        </div>
      )}
      <p>{known ? 'Select a star to see project details.' : loading ? 'Loading progress…' : 'Project totals unavailable.'}</p>
    </div>
    <ProjectOrbit branches={branches} focus={focus} state={state} status={status}
      onSelect={name=>setSelected(selected===name ? null : name)}/>
  </section>
}

export function ProjectOrbit({branches:items,focus,state,status,onSelect,renderWinner,center}) {
  const branches = items.map((branch,index)=>({...slots[index % slots.length],...branch}))
  const list = branches.length !== slots.length || branches.some(b=>b.names.length > 8)
  return <div className={list ? 'project-map map-list' : 'project-map'}>
    <svg className="map-orbits" viewBox="0 0 1200 960" aria-hidden="true">
      {branches.map(({title,color,start,end,heading,edge},index)=>
        <g key={title} color={color}>
          <path d={arc(start,end,418)} fill="none" stroke="currentColor" strokeOpacity=".52" strokeWidth="1.5"/>
          <path id={'title-'+index} d={arc(...heading,edge==='top'?248:292)} fill="none"/>
          <text fill="currentColor" textAnchor="middle">
            <textPath href={'#title-'+index} startOffset="50%">{title.toUpperCase()}</textPath>
          </text>
        </g>)}
    </svg>
    <div className="map-center">
      <span className="mark" aria-hidden="true"><i/><i/><i/></span>

      <div aria-live="polite">
        {center ?? (focus ? <><strong>{focus}</strong><span>{status(focus)}</span></> : <><strong>The Lab</strong><span>Reboot01</span></>)}
      </div>
    </div>
    {branches.map(({title,color,names,start,end,edge})=>
      <section key={title} aria-label={title} style={{'--branch':color}}>
        <h3>{title}</h3>
        {names.map((name,i)=>{
          const [x,y] = point(names.length===1 ? (start+end)/2 : start+(end-start)*i/(names.length-1),418)
          return <button key={name} type="button" className="map-star"
            style={{left:x/12+'%',top:y/9.6+'%'}}
            data-edge={edge}
            data-state={state(name)} aria-pressed={focus===name}
            aria-label={name+', '+status(name)}
            onClick={()=>onSelect(name)}>
            {renderWinner?.(name) ?? <Star/>}<span>{name}</span>
            {(focus===name || state(name)==='winner') && <small>{status(name)}</small>}
          </button>
        })}
      </section>)}
    </div>
}
