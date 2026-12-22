import React, {useState} from 'react'
import './project-map.css'

const branches = [
  {title:'Imperative', color:'#78f3d9', start:-136, end:-44, heading:[-143,-37],
    names:['go-reloaded','ascii-art','ascii-art-web','groupie-tracker','lem-in','forum']},
  {title:'Architecture', color:'#c4a5ff', start:191, end:112, heading:[198,102],
    names:['0-shell','multiplayer-fps','localhost','rt','filler','smart-road']},
  {title:'Full-Stack', color:'#91dfff', start:-11, end:58, heading:[78,-18],
    names:['make-your-game','real-time-forum','graphql','social-network','mini-framework','bomberman-dom','guidely']}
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

export default function ProjectMap({history,project}) {
  const [selected,setSelected] = useState(null)
  const current = project?.name?.toLowerCase()
  const earned = new Map()
  for (const row of history ?? []) {
    const key = row.name.toLowerCase()
    earned.set(key,(earned.get(key) ?? 0)+row.earned)
  }
  const focus = selected ?? (branches.some(b=>b.names.includes(current)) ? current : null)
  const status = name => [
    name === current && project.status,
    earned.has(name) && '+' + earned.get(name).toLocaleString('en') + ' XP'
  ].filter(Boolean).join(' · ') || (history ? 'No XP recorded' : 'XP unavailable')

  return <div className="project-map">
    <svg className="map-orbits" viewBox="0 0 1200 960" aria-hidden="true">
      {branches.map(({title,color,start,end,heading})=>
        <g key={title} color={color}>
          <path d={arc(start,end,418)} fill="none" stroke="currentColor" strokeOpacity=".52" strokeWidth="1.5"/>
          <path id={'title-'+title} d={arc(...heading,title==='Imperative'?248:292)} fill="none"/>
          <text fill="currentColor" textAnchor="middle">
            <textPath href={'#title-'+title} startOffset="50%">{title.toUpperCase()}</textPath>
          </text>
        </g>)}
    </svg>
    <div className="map-center">
      <span className="mark" aria-hidden="true"><i/><i/><i/></span>
      <h1>Project map</h1>
      <div aria-live="polite">
        {focus ? <><strong>{focus}</strong><span>{status(focus)}</span></> : 'Select a star'}
      </div>
    </div>
    {branches.map(({title,color,names,start,end},branch)=>
      <section key={title} aria-label={title} style={{'--branch':color}}>
        <h2>{title}</h2>
        {names.map((name,i)=>{
          const [x,y] = point(start+(end-start)*i/(names.length-1),418)
          return <button key={name} type="button" className="map-star"
            style={{left:x/12+'%',top:y/9.6+'%'}}
            data-edge={branch===0?'top':branch===1?'left':'right'}
            data-earned={earned.has(name)} aria-pressed={focus===name}
            aria-label={name+', '+status(name)}
            onClick={()=>setSelected(selected===name ? null : name)}>
            <Star/><span>{name}</span>
            {focus===name && <small>{status(name)}</small>}
          </button>
        })}
      </section>)}
  </div>
}
