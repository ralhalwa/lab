import React from 'react'
import {ArrowDown, ArrowUpRight, Trash2} from 'lucide-react'
import {StudentAvatar} from './StudentAvatar.jsx'
import './labs-intro.css'
import './instant-paper.css'
import './student-collection.css'

function Polaroid({login,openCard}) {
  const print = <span className="instant-paper print-paper">
    <StudentAvatar login={login}/>
    <strong style={{fontSize:Math.min(13,115/(login.length+1))+'cqw'}}>@{login}</strong>
  </span>
  if (!openCard) return <span className="instant-print" title={'@'+login}>{print}</span>
  return <button type="button" className="instant-print" aria-haspopup="dialog"
    aria-label={'View identity of @'+login} title={'@'+login}
    onClick={event=>openCard(login,event)}>
    {print}
  </button>
}

export function StudentIntro({names,directory,openCard}) {
  const photos = names ? names.slice(0,3) : []
  function browse(){
    directory.current.focus({preventScroll:true})
    directory.current.scrollIntoView({block:'start'})
  }
  return <section className="labs-intro photo-intro" aria-label="Student collection">
    <div className="photo-stage">
      {photos.map(login=><div className="floating-print" key={login}>
        <Polaroid login={login} openCard={openCard}/>
      </div>)}
    </div>
    <div className="play-copy">
      <h1>Meet the<br/>students.</h1>
      <button type="button" onClick={browse}><ArrowDown size={19}/>View directory</button>
    </div>
  </section>
}

export function PhotoGrid({logins,openCard,onRemove,ownLogin,label='Students',profileBase='#users/'}) {
  return <ul className="photo-grid" aria-label={label}>
    {logins.map(login=>{
      const own = login===ownLogin
      const href = own ? '#app' : profileBase+encodeURIComponent(login)
      return <li key={login}>
        {own ? <a href={href} aria-label="Open your profile"><Polaroid login={login}/></a> :
          <Polaroid login={login} openCard={openCard}/>}
        {(own || openCard) && <div className="photo-tools">
          <a href={href} aria-label={'Open profile of @'+login}>{own?'Your profile':'Profile'} <ArrowUpRight size={15}/></a>
          {onRemove && <button type="button" aria-label={'Delete @'+login} title="Delete student"
            aria-haspopup="dialog" onClick={()=>onRemove(login)}><Trash2 size={15}/></button>}
        </div>}
      </li>
    })}
  </ul>
}
