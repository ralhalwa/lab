import React, {useEffect, useRef, useState} from 'react'
import {ChevronUp, ChevronDown} from 'lucide-react'
import {resetPointer,trackPointer} from './LandingMotion.jsx'
import './story.css'

function Horizon() {
  return <>
    <circle cx="200" cy="121" r="79" fill="url(#skyline)" />
    {[0,1,2,3,4,5].map(i => <path key={i} d={`M121 ${122+i*13}h158`} stroke="#102b39" strokeWidth={2+i}/>)}
    <path fill="#0a172b" stroke="currentColor" d="M-10 99L43 128 67 120 136 171 173 178 200 190 249 172 287 137 305 146 372 91 410 119V330H-10Z"/>
    <g fill="none" stroke="currentColor" strokeWidth=".8">
      {Array.from({length:21},(_,i)=><path key={i} opacity=".55" d={`M0 ${110+i*9} Q57 ${158+i*6} 90 ${147+i*7} L165 ${184+i*5}L200 191 260 ${182+i*4} 323 ${137+i*7} 400 ${108+i*11}`}/>)}
    </g>
    <path d="M196 188 Q241 196 191 210 T202 245 T143 327" stroke="currentColor" strokeWidth="12" fill="none" className="lit"/>
    <path d="M195 188 Q241 196 191 210 C123 229 216 221 236 251 Q256 274 196 320H32 Q76 278 172 258 C285 232 72 236 187 208 Q236 196 195 188" fill="url(#skyline)" />
    <path d="M195 188 Q241 196 191 210 C97 231 275 227 206 266 L128 310" stroke="#fff" className="road-dashes" strokeDasharray="8 6" strokeWidth="2" fill="none"/>
  </>
}

function Terminal() {
  return <g transform="translate(10 2) scale(.95) rotate(-8 200 150)">
    <ellipse cx="200" cy="258" rx="173" ry="24" fill="#0d062e"/>
    <path fill="#4f398a" stroke="#d9cfff" d="M99 54L162 32H305L334 56V213L273 243H99Z"/>
    <path fill="#d7c7ff" d="M92 52L151 28H307L267 52Z"/>
    <path fill="#8670cb" d="M275 55L308 29L334 56V207L275 236Z"/>
    {Array.from({length:9},(_,i)=><path key={i} d={`M288 ${88+i*6}l36 -22`} stroke="#251b4d" strokeWidth="3"/>)}
    <rect x="75" y="50" width="207" height="192" rx="17" fill="url(#case)" stroke="white" strokeWidth="2"/>
    <rect x="89" y="63" width="179" height="141" rx="15" fill="#45397b"/>
    <rect x="96" y="69" width="165" height="127" rx="23" fill="#110e29" stroke="#a696dc" strokeWidth="3"/>
    <g stroke="#8fffea" strokeWidth="9" fill="none" className="lit">
      <path className="terminal-glyph" pathLength="1" d="M150 114L128 133 150 152M206 114L228 133 206 152M187 101L167 165"/>
    </g>
    <circle cx="102" cy="222" r="5" fill="#57ffcc"/>
    <path d="M181 220H255" stroke="#211845" strokeWidth="6"/>
    <path d="M68 244H265L240 282H25Z" fill="#e2d5ff" stroke="#927dd7" strokeWidth="3"/>
    {[0,1,2].map(i=><path key={i} d={`M${72-i*11} ${252+i*10}h178`} stroke="#554691" strokeWidth="7" strokeDasharray="13 4"/>)}
  </g>
}

function Peers() {
  const rows = ['00100000100','00010001000','00111111100','01111111110','11100100111','11111111111','10111111101','10100000101','00011011000']
  return <>
    <circle cx="202" cy="155" r="120" fill="url(#planet)" />
    <g transform="rotate(-21 200 150)" fill="none" stroke="currentColor">
      {[0,1,2,3,4].map(i=><ellipse key={i} cx="200" cy="150" rx={193+i*5} ry={39+i*4} strokeWidth={i===1?5:1}/>)}
    </g>
    {['translate(43 143) rotate(9)','translate(216 94) rotate(-8)'].map((transform,i)=>
      <g key={i} transform={transform} fill={i?'#9afaff':'#fff0fa'} stroke="#251634" strokeWidth="12" paintOrder="stroke">
        <path d={rows.map((row,y)=>[...row].map((bit,x)=>bit==='1'?`M${x*13} ${y*13}h13v13h-13Z`:'').join('')).join('')}/>
      </g>)}
    <path className="pixel-heart lit" d="M157 64h10V54h20v10h10V54h20v10h10v20h-10v10h-10v10h-10v10h-10v-10h-10V94h-10V84h-10Z" fill="#fff3d3" stroke="#852361" strokeWidth="4"/>
  </>
}

const channels = [
  {label:'Project map', title:'See the', accent:'journey.', color:'#70f5da', Artwork:React.memo(Horizon),
    copy:'Follow the stars across your project map. Finished projects glow. Pick a star to see when you earned it.'},
  {label:'XP history', title:'Keep', accent:'building.', color:'#b49aff', Artwork:React.memo(Terminal),
    copy:'Trace your XP curve back to the projects behind each jump. Check your level and see what’s in audit.'},
  {label:'Your labs', title:'Grow', accent:'together.', color:'#ff94ce', Artwork:React.memo(Peers),
    copy:'Open your lab ticket to find your teammates. Search by username and see who’s building alongside you.'},
]

const stars = Array.from({length:78},(_,i)=><circle key={i} cx={(i*127)%400} cy={(i*i*13+37)%300} r={i%9===0?1.9:.8} fill="white" opacity=".7"/>)

const LabTV = React.memo(function LabTV() {
  const section = useRef(null)
  const stage = useRef(null)
  const [index,setIndex] = useState(0)
  const {title,accent,copy,color} = channels[index]

  // Only the extra height of the sticky section drives tuning. Short screens
  // and reduced-motion layouts have no extra height and use the buttons.
  const range = useRef({start:0,travel:0})
  const current = useRef(0)
  useEffect(()=>{
    function sync(){
      const {start,travel} = range.current
      if(travel<=1) return
      const position = (window.scrollY-start)/travel
      const next = Math.max(0,Math.min(channels.length-1,Math.floor(position*channels.length)))
      if(next!==current.current) {
        current.current = next
        setIndex(next)
      }
    }
    function measure(){
      const rect = section.current.getBoundingClientRect()
      range.current = {
        start:window.scrollY+rect.top-parseFloat(getComputedStyle(section.current).scrollMarginTop),
        travel:rect.height-stage.current.offsetHeight
      }
      sync()
    }
    const resize = new ResizeObserver(measure)
    resize.observe(section.current)
    resize.observe(stage.current)
    resize.observe(section.current.closest('.landing'))
    window.addEventListener('scroll',sync,{passive:true})
    measure()
    return ()=>{
      resize.disconnect()
      window.removeEventListener('scroll',sync)
    }
  },[])

  function tune(next){
    const target = (next+channels.length)%channels.length
    const {start,travel} = range.current
    if(travel>1) window.scrollTo({top:start+travel*(target+.5)/channels.length,behavior:'instant'})
    current.current = target
    setIndex(target)
  }
  return <section className="story wrap" id="about" aria-labelledby="idea-title" ref={section}>
    <div className="broadcast" ref={stage} style={{'--ink':color}}>
      <div className="show-copy">
        <h2 id="idea-title">Inside the Lab</h2>
        <div aria-live="polite" aria-atomic="true">
          <div className="show-info" key={index}>
            <h3>{title}<br/><span>{accent}</span></h3>
            <p>{copy}</p>
          </div>
        </div>
      </div>
      <div className="television" onPointerMove={trackPointer} onPointerLeave={resetPointer}>
        <div className="tv-case">
          <div className="tv-rim">
            <div className="tv-screen">
              <div className="signal">
                <svg viewBox="0 0 400 300" aria-hidden="true">
                  {stars}
                  {channels.map(({label,Artwork,color},i)=>
                    <g key={label} className="tv-scene" data-active={index===i} color={color}><Artwork/></g>
                  )}
                  <rect width="400" height="300" fill="url(#scanlines)"/>
                  <path fill="white" className="lit" d="M48 46l3 15 14 3-14 3-3 15-3-15-14-3 14-3ZM356 202l3 11 10 2-10 2-3 11-3-11-10-2 10-2Z"/>
                </svg>
              </div>
              <span className="channel-no">CH 0{index+1}</span>
            </div>
          </div>
          <div className="tv-panel">
            <span className="tv-badge" aria-hidden="true">THE LAB<span>.</span></span>
            <button className="dial" aria-label="Next channel" onClick={()=>tune(index+1)}>
              <span style={{transform:'rotate('+(index*70-40)+'deg)'}}/>
            </button>
            <div className="tv-keys">
              <button aria-label="Channel up" onClick={()=>tune(index+1)}><ChevronUp/></button>
              <button aria-label="Channel down" onClick={()=>tune(index-1)}><ChevronDown/></button>
            </div>
            <div className="tv-vents"/>
            <span className="tv-light"/>
          </div>
        </div>
      </div>
      <div className="channel-selector" role="group" aria-label="Choose a channel">
        {channels.map(({label},i)=><button key={label} aria-pressed={i===index} onClick={()=>tune(i)}>
          <span>0{i+1}</span>{label}
        </button>)}
      </div>
    </div>
  </section>
})

export default function LabStory({onAccess,signedIn}) {
  return <>
    <svg width="0" height="0" aria-hidden="true" style={{position:'absolute'}}>
      <defs>
        <linearGradient id="skyline" x2="0" y2="1"><stop stopColor="#ffffdb"/><stop offset=".55" stopColor="#62ffdf"/><stop offset="1" stopColor="#436fe5"/></linearGradient>
        <linearGradient id="case" x2=".4" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#a597db"/></linearGradient>
        <linearGradient id="planet" x2=".2" y2="1"><stop stopColor="#ffa5ce"/><stop offset=".5" stopColor="#992781"/><stop offset="1" stopColor="#1a0f3b"/></linearGradient>
        <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0H4" stroke="#010217" opacity=".32"/></pattern>
      </defs>
    </svg>
    <LabTV/>
    <div className="journey-strip" aria-hidden="true">
      <div>{Array.from({length:6},(_,i)=><span key={i}>Code ✦ <em>Build</em> ✦ Repeat ✦ </span>)}</div>
    </div>
    <section className="release wrap" id="next" aria-labelledby="release-title">
      <div><h2 id="release-title">ENTER<br/>THE LAB.</h2>
      <p>{signedIn?'Open your profile to pick up where you left off.':'Sign in with your reboot01 account. If you need access, ask your lab admin.'}</p></div>
      <button className="pass" onPointerMove={trackPointer} onPointerLeave={resetPointer} onClick={onAccess}>
        <span>THE LAB / REBOOT01</span><strong>{signedIn?'MY SPACE':'STUDENT ACCESS'} ↗</strong><span>{signedIn?'OPEN PROFILE':'SIGN IN'}</span>
        <i aria-hidden="true"/>
      </button>
    </section>
  </>
}
