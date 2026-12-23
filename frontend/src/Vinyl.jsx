import React, {useEffect, useRef, useState} from 'react'
import {ArrowDown} from 'lucide-react'
import './vinyl.css'

const color = group=>((group?.id || 1)-1)%3

function Sleeve({group}) {
  const name = group?.name.trim() || 'Your group'
  const length = Array.from(name).length
  const longest = Math.max(...name.split(/\s+/).map(word=>Array.from(word).length))
  const size = length<=5 ? 22 : length<=11 ? Math.min(20,105/longest) : length<=15 ? 14 : length<=24 ? 11 : 8
  return <span className="lp-sleeve" title={name}>
    <i aria-hidden="true">///</i>
    <strong style={{fontSize:size+'cqw'}}>{name}</strong>
    {group.id && <small>#{name[0].toUpperCase()}{String(group.id).padStart(3,'0')}</small>}
  </span>
}

function RecordDisc() {
  return <span className="lp-disc" aria-hidden="true">
    <span className="lp-grooves"><i>///</i></span>
    <span className="lp-pin"/>
  </span>
}

export function GroupCard({group,onEdit}) {
  const art = <><RecordDisc/><Sleeve group={group}/></>
  return <div className="lp-card" data-vinyl={color(group)}>
    {onEdit ? <button type="button" className="lp-album" aria-label={'Manage group '+group.name}
      aria-haspopup="dialog" onClick={()=>onEdit(group)}>{art}</button> :
      <div className="lp-album">{art}</div>}
  </div>
}

export function VinylIntro({directory,editing}) {
  const stage = useRef(null)
  const [visible,setVisible] = useState(true)
  useEffect(()=>{
    const observer = new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting))
    observer.observe(stage.current)
    return ()=>observer.disconnect()
  },[])
  function browse(){
    directory.current.focus({preventScroll:true})
    directory.current.scrollIntoView({block:'start'})
  }
  return <section ref={stage} className="vortex" data-active={visible && !editing}>
    <div aria-hidden="true" className="vortex-field">
      <div className="vortex-orbit vinyl-left"><span/></div>
      <div className="vortex-orbit vinyl-right"><span/></div>
      <div className="vortex-orbit vinyl-far"><span/></div>
    </div>
    <div className="play-copy vortex-copy">
      <h1>The Groups.</h1>
      <button type="button" onClick={browse}><ArrowDown size={18}/>Browse groups</button>
    </div>
  </section>
}
