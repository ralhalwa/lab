import React from 'react'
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
    <path d="M195 188 Q241 196 191 210 C97 231 275 227 206 266 L128 310" stroke="#fff" strokeDasharray="8 6" strokeWidth="2" fill="none"/>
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
      <path d="M150 114L128 133 150 152M206 114L228 133 206 152M187 101L167 165"/>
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
    <path d="M157 64h10V54h20v10h10V54h20v10h10v20h-10v10h-10v10h-10v10h-10v-10h-10V94h-10V84h-10Z" fill="#fff3d3" stroke="#852361" strokeWidth="4" className="lit"/>
  </>
}

const prints = [
  ['01','See the journey.', 'Look back at the projects you’ve finished and the skills you picked up along the way.', '#70f5da', Horizon],
  ['02','Keep building.', 'Take the bug that stumped you yesterday and try a different fix today.', '#b49aff', Terminal],
  ['03','Grow together.', 'Compare solutions with a peer. Sometimes one question changes how you see your code.', '#ff94ce', Peers],
]

function Print({print: [number,title,caption,color,Artwork]}) {
  return <article className="print" style={{'--ink':color}}>
    <div className="print-index" aria-hidden="true">LAB / {number}</div>
    <div className="print-frame">
      <svg viewBox="0 0 400 300" aria-hidden="true">
        {Array.from({length:78},(_,i)=><circle key={i} cx={(i*127)%400} cy={(i*i*13+37)%300} r={i%9===0?1.9:.8} fill="white" opacity=".7"/>)}
        <g className="scene"><Artwork/></g>
        <rect width="400" height="300" fill="url(#scanlines)"/>
        <path fill="white" className="lit" d="M48 46l3 15 14 3-14 3-3 15-3-15-14-3 14-3ZM356 202l3 11 10 2-10 2-3 11-3-11-10-2 10-2Z"/>
      </svg>
    </div>
    <h3>{title}</h3>
    <p>{caption}</p>
  </article>
}

export default function LabStory({onAccess}) {
  return <>
    <svg width="0" height="0" aria-hidden="true" style={{position:'absolute'}}>
      <defs>
        <linearGradient id="skyline" x2="0" y2="1"><stop stopColor="#ffffdb"/><stop offset=".55" stopColor="#62ffdf"/><stop offset="1" stopColor="#436fe5"/></linearGradient>
        <linearGradient id="case" x2=".4" y2="1"><stop stopColor="#fff"/><stop offset="1" stopColor="#a597db"/></linearGradient>
        <linearGradient id="planet" x2=".2" y2="1"><stop stopColor="#ffa5ce"/><stop offset=".5" stopColor="#992781"/><stop offset="1" stopColor="#1a0f3b"/></linearGradient>
        <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0H4" stroke="#010217" opacity=".32"/></pattern>
      </defs>
    </svg>
    <section className="story wrap" id="about" aria-labelledby="idea-title">
      <div className="story-intro">
        <h2 id="idea-title">THE<br/>IDEA</h2>
        <p>At reboot01, a lot happens between your first commit and a passing audit. The Lab is a student space we’re building to help you see that progress.</p>
      </div>
      <div className="prints">{prints.map(print=><Print key={print[0]} print={print}/>)}</div>
    </section>
    <section className="release wrap" id="next" aria-labelledby="release-title">
      <div><h2 id="release-title">WHAT’S<br/>NEXT</h2>
      <p>Sign in with Reboot01 to view your profile. Progress tracking is coming next.</p></div>
      <button className="pass" onClick={onAccess}>
        <span>THE LAB / REBOOT01</span><strong>STUDENT ACCESS ↗</strong><span>SIGN IN</span>
        <i aria-hidden="true"/>
      </button>
    </section>
  </>
}
