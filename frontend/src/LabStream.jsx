import React,{useEffect,useRef,useState} from 'react'
import {ArrowUpRight,BookOpen,ClipboardCheck,Download,FileText,ImagePlus,Megaphone,Paperclip,Plus,Radio,Trash2,X} from 'lucide-react'
import './lab-stream.css'

export const uploadMB=50

const kinds = {
  announcement:{label:'Announcement',Icon:Megaphone},
  task:{label:'Task',Icon:ClipboardCheck},
  resource:{label:'Resource',Icon:BookOpen}
}

export async function request(lab,action,{post='',image,body,signal}={}) {
  const res = await fetch('/api/auth/'+action+'?lab='+lab+'&post='+post+(image==null?'':'&image='+image),{
    method:'POST',headers:{'X-Lab-Request':'1'},body,signal:AbortSignal.any([AbortSignal.timeout(body instanceof FormData ? 360000 : 60000),...(signal?[signal]:[])])
  })
  if(!res.ok) throw new Error(({409:'This item has changed. Refresh to see the latest version.',400:'Check your entries and attachment.',413:'Choose a file up to '+uploadMB+' MB.',
    415:'Use JPG, PNG, GIF or WebP images up to 50 megapixels.',401:'Please sign in again.',403:'You don’t have permission.',404:'This item is no longer available.'})[res.status] || 'Request failed. Please retry.')
  return res
}

const imageTypes='image/jpeg,image/png,image/gif,image/webp'
const maxImages=6

function DraftImage({file,remove,busy}){
  const ref=useRef(null)
  useEffect(()=>{
    const url=URL.createObjectURL(file)
    ref.current.src=url
    return ()=>URL.revokeObjectURL(url)
  },[file])
  return <div><img ref={ref} alt={file.name}/>
    <button type="button" disabled={busy} onClick={remove} aria-label={'Remove '+file.name}><X size={15}/></button>
  </div>
}

function Composer({lab,initial,onClose,onPublished}) {
  const dialog=useRef(null)
  const [images,setImages]=useState([])
  const [attachment,setAttachment]=useState(null)
  function choose(e,inline){
    const files=Array.from(e.target.files)
    e.target.value=''
    if(!files.length) return
    if(inline && images.length+files.length>maxImages) return setError('Add up to '+maxImages+' images.')
    if(inline && files.some(file=>!imageTypes.split(',').includes(file.type))) return setError('Choose JPG, PNG, GIF or WebP images.')
    const nextImages=inline?[...images,...files]:images
    const nextFile=inline?attachment:files[0]
    if(files.some(file=>!file.size)) return setError('Choose a nonempty file.')
    if(nextImages.reduce((sum,file)=>sum+file.size,nextFile?.size || 0)>uploadMB*1024*1024) return setError('Keep images and attachment under '+uploadMB+' MB in total.')
    setError('')
    setImages(nextImages)
    setAttachment(nextFile)
  }
  const [kind,setKind]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{dialog.current.showModal()},[])
  async function publish(e) {
    e.preventDefault()
    const body=new FormData(e.currentTarget)
    for(const image of images) body.append('images',image)
    if(attachment) body.append('file',attachment)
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
      <div className="post-uploads">
        <label><ImagePlus size={19}/><span>Add images<small>Show in post</small></span>
          <input type="file" multiple accept={imageTypes} disabled={busy || images.length===maxImages} onChange={e=>choose(e,true)}/>
        </label>
        <label><Paperclip size={19}/><span>{attachment?'Replace file':'Attach file'}<small>For download</small></span>
          <input type="file" disabled={busy} onChange={e=>choose(e,false)}/>
        </label>
      </div>
      <small>Up to {maxImages} images and 1 attachment · {uploadMB} MB total</small>
      {images.length>0 && <div className="draft-images">{images.map((file,i)=>
        <DraftImage key={i} file={file} busy={busy} remove={()=>{setImages(images.filter((_,j)=>i!==j));setError('')}}/>)}</div>}
      {attachment && <div className="draft-file"><Paperclip size={16}/><span>{attachment.name}</span>
        <button type="button" disabled={busy} aria-label="Remove attachment" onClick={()=>{setAttachment(null);setError('')}}><X size={16}/></button></div>}
      <p>Visible to everyone in <strong>{lab.name}</strong></p>
      {error && <p role="alert">{error}</p>}
      <button className="button button-primary" disabled={busy}>{busy?'Publishing…':'Publish '+kind}</button>
    </form>
  </dialog>
}

function PostImage({lab,post,action,index,alt}) {
  const box=useRef(null)
  const [url,setUrl]=useState('')
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    let preview
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting) return
      observer.disconnect()
      request(lab,action,{post:post.id,image:index,signal:controller.signal}).then(res=>res.blob()).then(blob=>{
        if(!controller.signal.aborted) {
          preview=URL.createObjectURL(blob)
          setUrl(preview)
        }
      }).catch(()=>{if(!controller.signal.aborted) setFailed(true)})
    })
    observer.observe(box.current)
    return ()=>{observer.disconnect();controller.abort();if(preview) URL.revokeObjectURL(preview)}
  },[lab,post.id,index,action])
  return <div ref={box} className="post-image">
    {failed ? <small role="alert">Couldn’t load image.</small> : url && <img src={url} alt={alt} onError={()=>setFailed(true)}/>}
  </div>
}

export function Attachment({lab,post,action='post-file'}) {
  const [busy,setBusy]=useState(false)
  const [failed,setFailed]=useState(false)
  async function download(){
    setBusy(true)
    setFailed(false)
    try {
      const file=await request(lab,action,{post:post.id})
      const link=document.createElement('a')
      link.href=URL.createObjectURL(await file.blob())
      link.download=post.filename
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    } catch {setFailed(true)} finally {setBusy(false)}
  }
  return <div className="post-file">
    {action==='submission-file' && post.media.startsWith('image/') && <PostImage lab={lab} post={post} action={action} alt={post.filename}/>}
    <button disabled={busy} onClick={download}><FileText size={18}/><span>{post.filename}</span>
      <small>{post.size>=1048576?(post.size/1048576).toFixed(1)+' MB':Math.ceil(post.size/1024)+' KB'}</small><Download size={17}/></button>
    {failed && <small role="alert">Couldn’t load the attachment. Try downloading again.</small>}
  </div>
}

export function Post({post,lab,admin,reload,detail,track}){
  const linked=post.kind==='task' && !detail
  const {Icon,label}=kinds[post.kind]
  const [error,setError]=useState('')
  async function remove(){
    if(!window.confirm(linked?'Delete this task and all student submissions and reviews?':'Delete this post and its files for the whole lab?')) return
    try {await request(lab,'delete-post',{post:post.id});reload()}
    catch(err){setError(err.message)}
  }
  return <article className="stream-post" data-kind={post.kind}>
    {!detail && <div className="track-index" aria-hidden="true"><Icon size={24}/><span>{String(track).padStart(2,'0')}</span></div>}
    <header><b>{label}</b>
      <span>{post.author?'@'+post.author:'Admin'}</span>
      <time dateTime={post.created}>{new Date(post.created).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</time>
      {admin && <button onClick={remove} aria-label={'Delete '+post.title}><Trash2 size={16}/></button>}
    </header>
    <h3>{linked ? <a className="task-link" href={'#labs/'+lab+'/tasks/'+post.id}>{post.title} <ArrowUpRight aria-hidden="true"/></a> : post.title}</h3>
    {post.due && <strong>Due {new Date(post.due+'T12:00').toLocaleDateString('en-GB',{dateStyle:'medium'})}</strong>}
    {post.body && <p>{post.body.split(/(https?:\/\/[^\s]+)/g).map((part,i)=>i%2?<a key={i} target="_blank" rel="noopener noreferrer" href={part}>{part}</a>:part)}</p>}
    {post.images>0 && <div className="post-images">
      {Array.from({length:post.images},(_,i)=><PostImage key={post.id+'-'+i} lab={lab} post={post} action="post-image" index={i} alt={post.title+' · Image '+(i+1)}/>)}
    </div>}
    {post.filename && <Attachment lab={lab} post={post}/>}
    {error && <p role="alert">{error}</p>}
  </article>
}

export function useLabData(lab,action,post=''){
  const [data,setData]=useState(null)
  const [error,setError]=useState('')
  const [version,setVersion]=useState(0)
  const reload=()=>setVersion(v=>v+1)
  useEffect(()=>{
    if(!action) return
    let controller
    async function refresh(){
      controller?.abort()
      controller=new AbortController()
      const {signal}=controller
      try {
        const data=await (await request(lab,action,{signal,post})).json()
        if(!signal.aborted){setData(data);setError('')}
      } catch(err){if(!signal.aborted)setError(err.message)}
    }
    refresh()
    const timer=setInterval(()=>{if(!document.hidden)refresh()},30000)
    window.addEventListener('focus',refresh)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);controller.abort()}
  },[lab,action,post,version])
  return {data,error,reload}
}

function Upcoming({lab,posts,postsError}){
  const meetings=useLabData(lab,'lab-events')
  const path='#labs/'+lab
  const now=Date.now()
  const items=[
    ...(meetings.data || []).filter(event=>event.labId===lab && event.at>=now)
      .map(event=>({...event,href:path+'/calendar/'+event.at+'/'+event.id})),
    ...(posts || []).filter(post=>post.kind==='task' && post.due)
      .map(post=>({...post,at:new Date(post.due+'T23:59:59.999').getTime(),href:path+'/tasks/'+post.id}))
      .filter(post=>post.at>=now)
  ].sort((a,b)=>a.at-b.at).slice(0,5)
  const failed=meetings.error || postsError
  return <aside className="lab-upcoming" aria-label="Upcoming">
    <header><h2>Upcoming<span>.</span></h2>
      <a href={path+'/calendar'}>View all <ArrowUpRight size={14}/></a>
    </header>
    {failed && <p role="status">Some dates are unavailable. Retrying…</p>}
    {!failed && !items.length && <p>{posts && meetings.data?'No upcoming meetings or deadlines.':'Loading dates…'}</p>}
    <div>{items.map(item=>{
      const date=new Date(item.at)
      const day=date.toLocaleDateString('en-GB',{month:'short'})
      const label=item.due?'Task due':'Meeting · '+date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
      return <a key={item.href} href={item.href}>
        <span className="agenda-date">{date.getDate()}<small>{day}</small></span>
        <span><time dateTime={item.due || date.toISOString()}>{label}</time>{item.title}</span>
      </a>
    })}</div>
  </aside>
}

export default function LabStream({lab,admin,onChange}){
  const {data:posts,error,reload}=useLabData(lab.id,'lab-posts')
  const [filter,setFilter]=useState('')
  const [compose,setCompose]=useState('')
  const visible=posts?.map((item,index)=>({...item,track:posts.length-index})).filter(item=>!filter || item.kind===filter)
  return <div className="stream-layout">
    <Upcoming lab={lab.id} posts={posts} postsError={error}/>
    <section className="lab-stream" aria-label="Lab stream">
      <div className="stream-tools">
        <div className="post-types">
          {['',...Object.keys(kinds)].map(key=><button key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{key?kinds[key].label+'s':'All'}{posts && <sup>{key?posts.filter(p=>p.kind===key).length:posts.length}</sup>}</button>)}
        </div>
        {admin && <button className="button button-primary" onClick={()=>setCompose(filter || 'announcement')}><Plus size={17}/>New post</button>}
      </div>
      {error ? <p role="alert">{error} <button className="button button-secondary" onClick={reload}>Retry</button></p> :
        !visible ? <p role="status">Loading posts…</p> :
        visible.length ? visible.map(post=><Post key={post.id} track={post.track} post={post} lab={lab.id} admin={admin} reload={()=>{reload();onChange()}}/>) :
        <div className="stream-empty"><Radio size={34}/><h3>{filter?'No '+kinds[filter].label.toLowerCase()+'s yet':'No posts yet'}</h3>
          <p>{admin?'Use New post to share an update with your lab.':'Announcements, tasks and resources will appear here.'}</p></div>}
      {compose && <Composer lab={lab} initial={compose} onClose={()=>setCompose('')} onPublished={()=>{setCompose('');setFilter('');reload()}}/>}
    </section>
  </div>
}
