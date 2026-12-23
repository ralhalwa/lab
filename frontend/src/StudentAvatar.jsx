import React, {useEffect, useRef, useState} from 'react'
import {useAuth} from './auth.jsx'
import {fetchRebootAvatar, getCachedRebootAvatar} from './lib/rebootAvatars.ts'

export function StudentAvatar({login, initials}) {
  const {nextSync} = useAuth()
  const element = useRef(null)
  const [photo,setPhoto] = useState(() => getCachedRebootAvatar(login))

  const [loaded,setLoaded] = useState(null)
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
    {(!photo || loaded!==photo) && <span style={{gridArea:'1/1'}}>{initials || login.slice(0,2)}</span>}
    {photo && <img key={photo} style={{gridArea:'1/1'}} decoding="async" src={photo} alt=""
      onLoad={()=>setLoaded(photo)} onError={()=>setPhoto(null)}/>}
  </span>
}
