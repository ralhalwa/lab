import React, {useEffect, useState} from 'react'
import './landing-motion.css'

export function useLandingMotion(root) {
  const [section,setSection] = useState('#top')
  useEffect(()=>{
    const page = root.current
    const hero = page.querySelector('.hero-stage')
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const about = page.querySelector('#about')
    const release = page.querySelector('#next')
    const trace = page.querySelector('.page-trace')
    let waiting = true
    let frame
    function paint(){
      frame = null
      const distance = window.scrollY
      const height = Math.max(1,document.documentElement.scrollHeight-innerHeight)
      const progress = Math.max(0,Math.min(1,distance/height))
      const next = release.getBoundingClientRect().top
      const intro = about.getBoundingClientRect().top
      setSection(progress>.985 || next<innerHeight*.45 ? '#next' : intro<innerHeight*.45 ? '#about' : '#top')
      const travel = Math.max(0,Math.min(1,distance/hero.offsetHeight))
      if(waiting && next < innerHeight-8){
        if(next>innerHeight*.14) release.classList.add('arrived')
        waiting = false
      }
      trace.style.transform = 'scaleX('+progress+')'
      if (!motion.matches) hero.style.setProperty('--travel',travel)
    }
    function schedule(){
      if (!frame) frame = requestAnimationFrame(paint)
    }
    const resize = new ResizeObserver(schedule)
    resize.observe(page)
    window.addEventListener('scroll',schedule,{passive:true})
    paint()
    return ()=>{
      window.removeEventListener('scroll',schedule)
      cancelAnimationFrame(frame)
      resize.disconnect()
    }
  },[root])
  return section
}

export function trackPointer(event){
  if (event.pointerType!=='mouse') return
  const node = event.currentTarget
  const rect = node.getBoundingClientRect()
  node.style.setProperty('--mx',(event.clientX-rect.left)/rect.width-.5)
  node.style.setProperty('--my',(event.clientY-rect.top)/rect.height-.5)
}
export function resetPointer(event){
  event.currentTarget.style.removeProperty('--mx')
  event.currentTarget.style.removeProperty('--my')
}

// Use a short-lived set of DOM sparks rather than running a second canvas.
export function sparkle(event, burst=false){
  const host = event.currentTarget
  if (!host.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const bounds = host.getBoundingClientRect()
  const x = event.clientX ? event.clientX-bounds.left : bounds.width/2
  const y = event.clientY ? event.clientY-bounds.top : bounds.height/2
  const total = burst ? 12 : 1
  for(let i=0;i<total;i++){
    const spark = document.createElement('i')
    const angle = (i+Math.random()*.4)*Math.PI*2/total
    const r = 45+Math.random()*70
    spark.className='lab-spark'
    spark.setAttribute('aria-hidden','true')
    spark.style.left=x+'px'
    spark.style.top=y+'px'
    spark.style.color=['#fff','#8affdf','#ceacff'][i%3]
    host.append(spark)
    const dx=burst ? Math.cos(angle)*r : Math.random()*24-12
    const dy=burst ? Math.sin(angle)*r : -28
    const flight=spark.animate([
      {transform:'scale(0)',opacity:0},
      {transform:'scale(1)',opacity:1,offset:.14},
      {transform:`translate(${dx}px,${dy}px) rotate(90deg) scale(0)`,opacity:0}
    ],{duration:burst?620:430,easing:'ease-out'})
    flight.onfinish=()=>spark.remove()
  }
}

export function moveHero(event){
  trackPointer(event)
  if (event.pointerType!=='mouse' || event.currentTarget.closest('[data-background-motion="off"]')) return
  const last = Number(event.currentTarget.dataset.sparkTime || 0)
  if(event.timeStamp-last<65) return
  event.currentTarget.dataset.sparkTime=event.timeStamp
  sparkle(event)
}

export function Orbit(){
  return <div className="hero-orbit" aria-hidden="true">
    <svg viewBox="-400 -260 800 520" fill="none">
      <defs>
        <linearGradient id="spectrum"><stop stopColor="#69ffdc"/><stop offset=".47" stopColor="#ebffff"/><stop offset=".8" stopColor="#ac94ff"/><stop offset="1" stopColor="#ff96e5"/></linearGradient>
        <path id="flare" d="M0 -19Q1 -2 16 0Q1 2 0 19Q-1 2 -16 0Q-1 -2 0 -19" fill="url(#spectrum)"/>
      </defs>
      <g className="orbit-lights">
        <use href="#flare" x="-301" y="142"/><use href="#flare" x="250" y="-161"/>
        <use href="#flare" transform="translate(-202 -71) scale(.55)"/>
      </g>
    </svg>
  </div>
}
