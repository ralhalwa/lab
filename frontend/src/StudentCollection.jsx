import React from 'react'
import {ArrowDown, ArrowUpRight, Trash2} from 'lucide-react'
import {StudentAvatar} from './StudentAvatar.jsx'
import './student-collection.css'

function Cartridge({login,openCard,shell,decorative=false}) {
  const color = Array.from(login || '').reduce((hash,c)=>hash*31+c.codePointAt(0) | 0,0) & 3
  const art = <span className="cart-body">
    <span className="cart-ribs"/>
    <span className="cart-face">
      <span className="cart-photo">
        {login ? <>
          <StudentAvatar login={login}/>
          <strong style={{fontSize:Math.min(shell===undefined?10.5:7.6,(shell===undefined?112:84)/(login.length+1))+'cqw'}}>@{login}</strong>
        </> : <span className="cart-logo">THE LAB<span>///</span></span>}
      </span>
    </span>
  </span>
  if (decorative || !login) return <span className="player-cart" data-shell={shell} aria-hidden="true">{art}</span>
  return <button type="button" className="player-cart" data-shell={shell ?? color}
    aria-haspopup="dialog" aria-label={'View identity of @'+login} title={'@'+login}
    onClick={event=>openCard(login,event)}>{art}</button>
}

function PixelTrail() {
  return <svg className="pixel-trail" viewBox="0 0 1200 500" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="trail-color" x2="1" y2=".6">
        <stop stopColor="#fe62fa"/><stop offset=".4" stopColor="#bb80fd" stopOpacity=".12"/>
        <stop offset=".9" stopColor="#8e97fc" stopOpacity=".35"/><stop offset="1" stopColor="#97faff"/>
      </linearGradient>
    </defs>
    {[0,6,12].map(d=><path key={d} transform={'translate(0 '+d+')'}
      d="M-80 320 Q440 -38 365 100 T10 372 M1260 38 Q1010 88 940 264 C850 375 690 487 838 444 Q1030 390 1260 188"
      stroke="url(#trail-color)" fill="none" strokeWidth="1.25"/>)}
    {[[330,162,6],[398,56,11],[266,446,4],[771,397,4],[1070,68,9],[1039,97,4],[350,25,4],[307,399,5]].map(([x,y,r],i)=>
      <path key={x} transform={'translate('+x+' '+y+') scale('+r/6+')'} fill={['#89fff4','#fb8aef','#fff4b9'][i%3]}
        d="M-2 -6H2V-2H6V2H2V6H-2V2H-6V-2H-2Z"/>)}
  </svg>
}

export function PlayerIntro({names,directory,openCard}) {
  function browse(){
    directory.current.focus({preventScroll:true})
    directory.current.scrollIntoView({block:'start'})
  }
  return <section className="player-intro" aria-label="Student collection">
    <PixelTrail/>
    <div className="player-copy">
      <h1>Meet the<br/><span>students.</span></h1>
      <button type="button" className="player-browse" onClick={browse}><ArrowDown size={20}/>View directory</button>
    </div>
    <div className="player-heart" aria-hidden="true"><i/></div>
    {[0,2,3,1].map((shell,i)=><div className={'player-float player-float-'+i} key={i}>
      <div><Cartridge login={names?.[i]} shell={shell} decorative={i>1} openCard={openCard}/></div>
    </div>)}
  </section>
}

export function CartridgeGrid({logins,openCard,onRemove}) {
  return <ul className="cartridge-grid" aria-label="Students">
    {logins.map(login=><li key={login}>
      <Cartridge login={login} openCard={openCard}/>
      <div className="cart-tools">
        <a href={'#users/'+encodeURIComponent(login)} aria-label={'Open profile of @'+login}>Profile <ArrowUpRight size={15}/></a>
        <button type="button" aria-label={'Delete @'+login} title="Delete student"
          aria-haspopup="dialog" onClick={()=>onRemove(login)}><Trash2 size={15}/></button>
      </div>
    </li>)}
  </ul>
}
