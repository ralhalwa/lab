import React,{useEffect,useRef,useState} from 'react'
import {BookOpen,ClipboardCheck,Download,FileText,Megaphone,Paperclip,Plus,Radio,Trash2,X} from 'lucide-react'
import './lab-stream.css'

const kinds = {
  announcement:{label:'Announcement',Icon:Megaphone},
  task:{label:'Task',Icon:ClipboardCheck},
  resource:{label:'Resource',Icon:BookOpen}
}

async function request(lab,action,{post='',body,signal}={}) {
  const res = await fetch('/api/auth/'+action+'?lab='+lab+'&post='+post,{
    method:'POST',headers:{'X-Lab-Request':'1'},body,signal:AbortSignal.any([AbortSignal.timeout(60000),...(signal?[signal]:[])])
  })
  if(!res.ok) throw new Error(({400:'Check your post and attachment.',413:'Choose a file under 10 MB.',
    401:'Please sign in again.',403:'You don’t have permission.',404:'This item is no longer available.'})[res.status] || 'Request failed. Please retry.')
  return res
}

function Composer({lab,initial,onClose,onPublished}) {
  const dialog=useRef(null)
  const [kind,setKind]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{dialog.current.showModal()},[])
  async function publish(e) {
    e.preventDefault()
    const body=new FormData(e.currentTarget)
    const file=body.get('file')
    if(!file.name) body.delete('file')
    else if(!file.size || file.size>10*1024*1024) return setError('Choose a nonempty file up to 10 MB.')
    body.set('kind',kind)
    setBusy(true)
    try {
      await request(lab.id,'publish-post',{body})
      onPublished(kind)
    } catch(err) {setError(err.message);setBusy(false)}
  }
  return <dialog ref={dialog} className="access-dialog student-dialog lab-dialog post-editor"
    aria-label="New post" onCancel={e=>busy?e.preventDefault():onClose()}>
    <form className="student-dialog-body" onSubmit={publish}>
      <button type="button" className="login-close" aria-label="Close" onClick={onClose} disabled={busy}><X/></button>
      <h2>New post<span>.</span></h2>
      <div className="post-types">{Object.entries(kinds).map(([key,{label,Icon}])=>
        <button key={key} type="button" disabled={busy} aria-pressed={kind===key} onClick={()=>setKind(key)}><Icon size={17}/>{label}</button>)}</div>
      <label className="lab-field">Title<input autoFocus name="title" required maxLength={120} pattern=".*\S.*" placeholder="Give your post a title"/></label>
      <label className="lab-field">Details<textarea name="body" maxLength={5000} rows={4} placeholder="Share details or paste a link…"/></label>
      {kind==='task' && <label className="lab-field">Due date (optional)<input type="date" name="due"/></label>}
      <label className="lab-field"><span><Paperclip size={14}/> Image or file · Up to 10 MB</span><input type="file" name="file"/></label>
      <p>Visible to everyone in <strong>{lab.name}</strong></p>
      {error && <p role="alert">{error}</p>}
      <button className="button button-primary" disabled={busy}>{busy?'Publishing…':'Publish '+kind}</button>
    </form>
  </dialog>
}

function Attachment({lab,post}) {
  const box=useRef(null)
  const [url,setUrl]=useState('')
  const [failed,setFailed]=useState(false)
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    if(!post.media.startsWith('image/')) return
    const controller=new AbortController()
    let preview
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting) return
      observer.disconnect()
      request(lab,'post-file',{post:post.id,signal:controller.signal}).then(res=>res.blob()).then(blob=>{
        if(!controller.signal.aborted) {
          preview=URL.createObjectURL(blob)
          setUrl(preview)
        }
      }).catch(()=>{if(!controller.signal.aborted) setFailed(true)})
    })
    observer.observe(box.current)
    return ()=>{observer.disconnect();controller.abort();if(preview) URL.revokeObjectURL(preview)}
  },[lab,post.id,post.media])
  async function download(){
    setBusy(true)
    setFailed(false)
    try {
      const file=await request(lab,'post-file',{post:post.id})
      const link=document.createElement('a')
      link.href=URL.createObjectURL(await file.blob())
      link.download=post.filename
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    } catch {setFailed(true)} finally {setBusy(false)}
  }
  return <div ref={box} className="post-file">
    {url && <img src={url} alt={post.filename}/>}
    <button disabled={busy} onClick={download}><FileText size={18}/><span>{post.filename}</span>
      <small>{Math.ceil(post.size/1024)} KB</small><Download size={17}/></button>
    {failed && <small role="alert">Couldn’t load the attachment. Try downloading again.</small>}
  </div>
}

function Post({post,lab,admin,reload}){
  const {Icon,label}=kinds[post.kind]
  const [error,setError]=useState('')
  async function remove(){
    if(!window.confirm('Delete this post and its attachment for the whole lab?')) return
    try {await request(lab,'delete-post',{post:post.id});reload()}
    catch(err){setError(err.message)}
  }
  return <article className="stream-post" data-kind={post.kind}>
    <header><b><Icon size={16}/>{label}</b>
      <span>{post.author?'@'+post.author:'Admin'}</span>
      <time dateTime={post.created}>{new Date(post.created).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</time>
      {admin && <button onClick={remove} aria-label={'Delete '+post.title}><Trash2 size={16}/></button>}
    </header>
    <h3>{post.title}</h3>
    {post.due && <strong>Due {new Date(post.due+'T12:00').toLocaleDateString('en-GB',{dateStyle:'medium'})}</strong>}
    {post.body && <p>{post.body.split(/(https?:\/\/[^\s]+)/g).map((part,i)=>i%2?<a key={i} target="_blank" rel="noopener noreferrer" href={part}>{part}</a>:part)}</p>}
    {post.filename && <Attachment lab={lab} post={post}/>}
    {error && <p role="alert">{error}</p>}
  </article>
}

export default function LabStream({lab,admin}){
  const [posts,setPosts]=useState(null)
  const [error,setError]=useState('')
  const [filter,setFilter]=useState('')
  const [compose,setCompose]=useState('')
  const [version,setVersion]=useState(0)
  const reload=()=>setVersion(v=>v+1)
  useEffect(()=>{
    let controller
    async function refresh(){
      controller?.abort()
      controller=new AbortController()
      const {signal}=controller
      try {
        const data=await (await request(lab.id,'lab-posts',{signal})).json()
        if(!signal.aborted){setPosts(data);setError('')}
      } catch(err){if(!signal.aborted)setError(err.message)}
    }
    refresh()
    const timer=setInterval(()=>{if(!document.hidden)refresh()},30000)
    window.addEventListener('focus',refresh)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);controller.abort()}
  },[lab.id,version])
  const visible=posts?.filter(item=>!filter || item.kind===filter)
  return <section className="lab-stream" aria-label="Lab stream">
    <div className="stream-tools">
      <div className="post-types">
        {['',...Object.keys(kinds)].map(key=><button key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{key?kinds[key].label+'s':'All'}</button>)}
      </div>
      {admin && <button className="button button-primary" onClick={()=>setCompose(filter || 'announcement')}><Plus size={17}/>New post</button>}
    </div>
    {error ? <p role="alert">{error} <button className="button button-secondary" onClick={reload}>Retry</button></p> :
      !visible ? <p role="status">Loading posts…</p> :
      visible.length ? visible.map(post=><Post key={post.id} post={post} lab={lab.id} admin={admin} reload={reload}/>) :
      <div className="stream-empty"><Radio size={34}/><h3>{filter?'No '+kinds[filter].label.toLowerCase()+'s yet':'No posts yet'}</h3>
        <p>{admin?'Use New post to share an update with your lab.':'Announcements, tasks and resources will appear here.'}</p></div>}
    {compose && <Composer lab={lab} initial={compose} onClose={()=>setCompose('')} onPublished={()=>{setCompose('');setFilter('');reload()}}/>}
  </section>
}
