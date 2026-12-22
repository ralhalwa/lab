import {AuthProvider, ProtectedRoute, useAuth} from './auth.jsx'
import WaveGrid from "./WaveGrid.jsx"
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUpRight, ArrowDown, Menu, X, ScanLine, Eye, EyeOff } from 'lucide-react'
import './tokens.css'
import './styles.css'
import './background.css'
import LabStory from './LabStory.jsx'
import { useSiteSettings } from './useSiteSettings.js'

const Mark = () => <span className="mark" aria-hidden="true"><i/><i/><i/></span>
const Brand = () => <a className="brand" href="#top" aria-label="The Lab home"><Mark/><span>THE LAB<span className="brand-dot">.</span></span></a>
function Primary({children, onClick, href}) {
  const body = <>{children}<ArrowUpRight size={19} strokeWidth={1.8}/></>
  return href ? <a className="button button-primary" href={href}>{body}</a> : <button className="button button-primary" onClick={onClick}>{body}</button>
}
function Secondary({children,onClick,href}) {
  const body=<>{children}<ArrowUpRight size={16} strokeWidth={1.8}/></>
  return href ? <a href={href} className="button button-secondary">{body}</a> : <button className="button button-secondary" onClick={onClick}>{body}</button>
}

function LabTicker() {
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setPaused(preference.matches)
    preference.addEventListener('change', onChange)
    return () => preference.removeEventListener('change', onChange)
  }, [])
  return (
    <button type="button" className="lab-ticker"
      aria-label={paused ? 'Resume Enter the Lab banner' : 'Pause Enter the Lab banner'}
      data-paused={paused} onClick={() => setPaused(!paused)}>
      <span className="ticker-track" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <span key={i}>ENTER THE LAB</span>
        ))}
      </span>
    </button>
  )
}

const sections = [['#top', 'Home'], ['#about', 'About the Lab'], ['#next', 'What’s next']]

function LoginPage({close}) {
  const {login} = useAuth()
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const VisibilityIcon = visible ? EyeOff : Eye
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    setBusy(true)
    setError('')
    try {
      await login(form.elements.identifier.value, form.elements.password.value)
    } catch (err) {
      setError(err.constructor === Error ? err.message : 'Connection failed. Check your network and try again.')
    } finally {
      form.elements.password.value = ''
      setBusy(false)
      setVisible(false)
    }
  }

  return (
    <form className="login" method="dialog" onSubmit={submit}
      onInput={() => setError('')} aria-describedby="login-note" aria-busy={busy}>
      <div className="login-label"><Mark/> STUDENT ACCESS</div>
      <h2 id="login-title">WELCOME BACK<span>.</span></h2>
      <label htmlFor="student-id">Username or email</label>
      <input name="identifier" autoComplete="username" disabled={busy} id="student-id" required pattern=".*\S.*" autoCapitalize="none"
        spellCheck={false} placeholder="Your student login" />
      <label htmlFor="student-password">Password</label>
      <div className="password-field">
        <input name="password" autoComplete="current-password" disabled={busy} id="student-password" type={visible ? 'text' : 'password'}
          placeholder="Enter your password" required />
        <button type="button" aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible(!visible)}><VisibilityIcon size={19}/></button>
      </div>
      <button type="submit" disabled={busy} className="button button-primary">
        {busy ? <>Signing in… <span className="spinner"/></> : <>Log in <ArrowUpRight size={19}/></>}
      </button>
      <p role="status" id="login-note" className={error ? 'login-error' : ''}>
        {error || 'Use your Reboot01 account.'}
      </p>
      <button className="login-close" type="button" aria-label="Close login" onClick={close}><X size={20}/></button>
    </form>
  )
}

function StudentSpace() {
  const {user,logout,refreshUser,restoreError} = useAuth()
  const [error,setError] = useState(false)
  const [busy,setBusy] = useState(false)
  async function run(action) {
    setBusy(true)
    setError(false)
    try { await action() } catch { setError(true) } finally { setBusy(false) }
  }
  return <div className="student-space">
    <header className="site-header wrap"><Brand/><button className="button button-secondary" disabled={busy} onClick={()=>run(logout)}>Log out</button></header>
    <main className="wrap">
      <div className="section-label"><span className="slash"/> REBOOT01 / MY SPACE</div>
      <h1>WELCOME BACK<span className="gradient-text">.</span></h1>
      <p>{[user.firstName,user.lastName].filter(Boolean).join(' ') || user.login || 'Signed in with Reboot01'}</p>
      {user.login && user.firstName && <p>@{user.login}</p>}
      {user.email && <p>{user.email}</p>}
      <p role="status">{error ? 'Could not log out. Please retry.' : restoreError ? 'Unable to refresh your session.' : !user.login ? 'Profile details unavailable.' : ''}</p>
      <button className="button button-primary" disabled={busy} onClick={()=>run(refreshUser)}>Refresh profile</button>
    </main>
  </div>
}

function App() {
 const [active, setActive] = useState(location.hash || '#top')
 useEffect(() => {
   const update = () => setActive(location.hash || '#top')
   window.addEventListener('hashchange', update)
   return () => window.removeEventListener('hashchange', update)
 }, [])
 if (active === '#app') return <ProtectedRoute><StudentSpace/></ProtectedRoute>
 return <Landing active={active}/>
}

function Landing({active}) {
 const {isAuthenticated,isLoading} = useAuth()
 const settings=useSiteSettings()
 const [loginKey,setLoginKey]=useState(0)
 const [mobile,setMobile]=useState(false)
 const dialog=useRef(null)
 function access() {
   location.hash = isAuthenticated ? '#app' : '#login'
 }
 useEffect(() => {
   if (active !== '#login') dialog.current.close()
   else if (!isLoading && isAuthenticated) location.replace('#app')
   else if (!isLoading && !dialog.current.open) dialog.current.showModal()
 }, [active,isAuthenticated,isLoading])
 return <div className="site" id="top" style={{'--lab-background-cycle': settings.backgroundCycleSeconds + 's'}} data-background-motion={settings.backgroundMotionEnabled ? 'on' : 'off'}>
   <div className="lab-background" aria-hidden="true">
     <WaveGrid {...settings}/>
     <div className="lab-glow lab-glow--mint"/>
     <div className="lab-glow lab-glow--violet"/>
     <div className="lab-glow lab-glow--blue"/>
     <div className="lab-stars">
       <i/><i/><i/><i/><i/><i/>
     </div>
   </div>
   <LabTicker/>
   <header className="site-header wrap" onKeyDown={event => {
     if (event.key === 'Escape') setMobile(false)
   }} onClick={event => {
     if (event.target.closest('a, .button-secondary')) setMobile(false)
   }}>
     <Brand/>
     <nav className={'navigation '+(mobile?'navigation-open':'')} aria-label="Main navigation">
       {sections.map(([href, label]) => (
         <a key={href} href={href} aria-current={active === href ? 'location' : undefined}>{label}</a>
       ))}
     </nav>
     <div className="header-actions"><Secondary onClick={access}>{isAuthenticated ? "My space" : "Student access"}</Secondary><button className="mobile-toggle" aria-label={mobile?'Close menu':'Open menu'} aria-expanded={mobile} onClick={()=>setMobile(!mobile)}>{mobile?<X/>:<Menu/>}</button></div>
   </header>
   <main>
    <section className="hero wrap" aria-labelledby="hero-heading">
      <div className="hero-stage">
        <div className="hero-copy">
          <div className="eyebrow"><span className="live-dot"/> REBOOT01 STUDENT SPACE</div>
          <h1 id="hero-heading"><span>MAKE</span> <span>PROGRESS</span> <span>VISIBLE.</span></h1>
          <Primary href="#about">Explore the Lab</Primary>
        </div>
        <div className="hero-image"><img src="/images/community-cutout.png" alt="Four members of the reboot01 community" /></div>
        <div className="hero-motto">
          <div className="eyebrow"><span className="corner-line"/> THE LAB</div>
          <p><span>YOUR</span> <span>JOURNEY.</span> <span>YOUR PACE.</span></p>
        </div>
      </div>
      <div className="hero-bottom"><span>BUILT FOR THE COMMUNITY</span><span className="bottom-line"/><a href="#about" className="scroll-link">SCROLL TO EXPLORE <ArrowDown size={13}/></a></div>
    </section>
    <LabStory onAccess={access}/>
   </main>
   <footer className="site-footer wrap"><Brand/><span>A student-space concept for reboot01.</span><a href="#top" className="text-link">Back to top <ArrowUpRight size={16}/></a></footer>
   <dialog ref={dialog} className="access-dialog" aria-labelledby="login-title"
     onClose={()=>{
       setLoginKey(key => key + 1)
       if (location.hash === '#login') location.replace('#top')
     }} onClick={e=>{if(e.target===dialog.current) dialog.current.close()}}>
     <LoginPage key={loginKey} close={()=>dialog.current.close()}/>
   </dialog>
 </div>
}

const colors=[['Background','#090A0E'],['Surface','#11141B'],['Raised surface','#191D26'],['Border','#303742'],['Text','#F3F6F3'],['Muted text','#A5AFB9'],['Mint','#77E9CE'],['Ice','#C8E8F8'],['Violet','#BC91FC'],['Pink','#EC8DDA'],['Warning','#F9D48C'],['Error','#FF9D9D']]
const scale=[4,8,12,16,24,32,48,64,96]
function DesignSystem(){
 const [focus,setFocus]=useState(false)
 return <div className="design-board wrap">
   <header className="board-header"><Brand/><span className="eyebrow">DESIGN SYSTEM / V0.1</span></header>
   <div className="board-intro"><div className="section-label"><span className="slash"/> VISUAL IDENTITY</div><h1>THE LAB<span className="gradient-text">.</span><br/>NEON SYSTEM</h1><p>Dark editorial energy meets an approachable, precise student experience. Use light and color for hierarchy, not decoration.</p><div className="board-sub"><span>LANDING PAGE</span><span>DESKTOP + MOBILE</span><span>REACT TOKENS</span></div></div>
   <section className="board-section"><div className="section-label"><span className="slash"/> COLOR SYSTEM</div><h2>LIGHT ON BLACK.</h2><div className="swatch-grid">{colors.map(([name,hex])=><div className="swatch" key={name}><div style={{backgroundColor:hex}} className="color-block"/><strong>{name}</strong><span>{hex}</span></div>)}</div><div className="gradient-swatch"><div/><p>Primary iridescent gradient <span>105° · Mint 0% → Ice 43% → Violet 100%</span></p></div></section>
   <section className="board-section"><div className="section-label"><span className="slash"/> TYPOGRAPHY</div><h2>THREE VOICES.</h2><div className="type-grid">
    <div className="type-sample"><span className="mono">DISPLAY · BARLOW CONDENSED BOLD</span><div className="display-sample">MAKE<br/><span className="gradient-text">PROGRESS.</span></div><span className="note">Hero 120/100 px · H2 64/57 px · Letter spacing −1%</span></div>
    <div className="type-sample"><span className="mono">BODY · SPACE GROTESK REGULAR / BOLD</span><div className="body-sample"><strong>Built for students.</strong><p>Make the learning journey easier to navigate. This is how body copy looks on the dark base.</p></div><span className="note">Body 18/28 px · UI 14/20 px · Card title 23/29 px</span></div>
    <div className="type-sample"><span className="mono">TECHNICAL · DM MONO REGULAR</span><div className="mono-sample">REBOOT01<br/>A STUDENT SPACE<br/>ABCDEF 0123456789</div><span className="note">Labels 12/18 px · Tracking 0.10 em · Uppercase</span></div>
   </div></section>
   <section className="board-section"><div className="section-label"><span className="slash"/> COMPONENTS</div><h2>THE BUILDING BLOCKS.</h2><div className="components-grid">
     <div className="component-preview"><span className="mono">PRIMARY / DEFAULT</span><Primary onClick={()=>{}}>Explore the Lab</Primary><span className="note">48–52 px high · gradient fill · dark text · pill</span><span className="mono">SECONDARY / DEFAULT</span><Secondary onClick={()=>{}}>Student access</Secondary><span className="note">44 px high · 1 px border · transparent</span><span className="mono">LINK / FOCUS</span><button className="text-link forced-focus" onClick={()=>setFocus(!focus)}>What's next <ArrowDown size={16}/></button><span className="note">Visible mint outline (2 px) · offset 4 px</span></div>
     <div className="component-preview"><span className="mono">BRAND / SECTION LABEL</span><Brand/><div className="section-label"><span className="slash"/> THE IDEA</div><span className="note">Slash mark · gradient · DM Mono label</span><span className="mono">CARD / DEFAULT</span><article className="value-card teal"><div className="value-icon"><ScanLine size={31} strokeWidth={1.6}/></div><h3>See the journey.</h3><p>Make learning progress easier to understand.</p><span className="card-corner"/></article></div>
     <div className="component-preview"><span className="mono">BORDERS / SURFACES</span><div className="surface-sample">Surface · #11141B</div><div className="surface-sample raised">Raised · #191D26</div><span className="mono">STATUS / SEMANTIC</span><div className="status-set"><span><i className="status-dot mint"/>Ready</span><span><i className="status-dot amber"/>Attention</span><span><i className="status-dot error"/>Error</span></div><span className="note">Always pair semantic color with readable text.</span><span className="mono">RADIUS</span><div className="radius-sample"><div>8</div><div>20</div><div>999</div></div></div>
   </div></section>
   <section className="board-section"><div className="section-label"><span className="slash"/> LAYOUT</div><h2>GIVE IT SPACE.</h2><div className="spacing-grid">{scale.map(n=><div key={n}><div style={{width:n,height:n}}/><span>{n} px</span></div>)}</div><div className="layout-spec"><strong>Desktop / 1440 px</strong><p>1280 max-width · 80 px margins · 24 px gutters · 12-column reference grid</p><div className="columns">{Array.from({length:12},(_,i)=><i key={i}/>)}</div><strong>Mobile / 390 px</strong><p>20 px margins · 16 px gutters · one-column content flow; stacking hero and cards.</p></div></section>
   <footer className="board-footer"><Brand/><span>Concept only. Design tokens are versioned in tokens.css.</span></footer>
 </div>
}
createRoot(document.getElementById('root')).render((document.body.dataset.preview==='design'||new URLSearchParams(location.search).has('design')) ? <DesignSystem/> : <AuthProvider><App/></AuthProvider>)
