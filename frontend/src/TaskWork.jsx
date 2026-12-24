import React,{useState} from 'react'
import {ArrowLeft,CheckCheck,Clock,Paperclip,Send} from 'lucide-react'
import {StudentAvatar} from './StudentAvatar.jsx'
import {uploadMB,Attachment,Post,request,useLabData} from './LabStream.jsx'

function WorkForm({lab,task,item,onSaved}){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function save(event){
    event.preventDefault()
    const fields=new FormData(event.currentTarget)
    if(!item){
      const file=fields.get('file')
      if(!file.name) fields.delete('file')
      else if(!file.size || file.size>uploadMB*1024*1024) return setError('Choose a nonempty file up to '+uploadMB+' MB.')
      if(!fields.has('file') && !fields.get('body').trim()) return setError('Write a response or attach a file first.')
    }
    setBusy(true)
    setError('')
    try {
      if(item){
        const grade=fields.get('grade')
        await request(lab,'review-submission',{post:item.id,body:JSON.stringify({
          grade:grade===''?null:Number(grade),feedback:fields.get('feedback')
        })})
      } else {
        await request(lab,'submit-task',{post:task,body:fields})
      }
      onSaved()
    } catch(err){setBusy(false);setError(err.message)}
  }
  return <form className="post-editor work-form" onSubmit={save}>
    {item ? <>
      <label className="lab-field">Feedback (optional)
        <textarea name="feedback" rows={2} maxLength={2000} placeholder="Leave a note for the student…"/>
      </label>
      <label className="lab-field">Grade (optional)
        <input name="grade" type="number" step="any" min="0" max="100" placeholder="Out of 100"/>
      </label>
    </> : <>
      <h2>Your work</h2>
      <p>Write a response, attach a file, or do both. You can submit once.</p>
      <label className="lab-field">Response<textarea name="body" rows={4} maxLength={5000} placeholder="Write your answer or paste a link…"/></label>
      <label className="lab-field"><span><Paperclip size={14}/> File or image · Up to {uploadMB} MB</span><input type="file" name="file" onChange={()=>setError('')}/></label>
    </>}
    {error && <p role="alert">{error}</p>}
    <button className="button button-primary" disabled={busy}>
      {item?<CheckCheck size={17}/>:<Send size={16}/>}{busy?'Saving…':item?'Mark reviewed':'Submit work'}
    </button>
  </form>
}

function Submission({lab,item,admin,onSaved}){
  return <article className="stream-post submission">
    <header>
      {admin && <StudentAvatar login={item.login}/>}
      <span>{admin?'@'+item.login:'Your submission'}</span>
      <b>{item.reviewed?<><CheckCheck size={16}/>Reviewed</>:<><Clock size={15}/>Awaiting review</>}</b>
      <time dateTime={item.created}>{new Date(item.created).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</time>
    </header>
    {admin && <h3><a href={'#labs/'+lab+'/tasks/'+item.task}>{item.title} ↗</a></h3>}
    {item.body && <p>{item.body}</p>}
    {item.filename && <Attachment lab={lab} post={item} action="submission-file"/>}
    {item.reviewed ? <>
      {item.grade!=null && <strong>Grade · {item.grade} / 100</strong>}
      {item.feedback && <p><b>Feedback</b>{item.feedback}</p>}
    </> : admin && <WorkForm lab={lab} item={item} onSaved={onSaved}/>}
  </article>
}

export default function TaskWork({lab,task,admin,onChange}){
  const [reviewed,setReviewed]=useState(false)
  const posts=useLabData(lab,task?'lab-posts':null)
  const work=useLabData(lab,'submissions',task)
  const post=posts.data?.find(p=>p.kind==='task' && p.id===task)
  const rows=work.data?.filter(item=>!admin || Boolean(item.reviewed)===reviewed)
  const refresh=()=>{work.reload();onChange()}
  const error=posts.error || work.error
  return <section className="lab-stream task-space" aria-label={task?'Task details':'Review submissions'}>
    {task && <a className="text-link task-back" href={'#labs/'+lab}><ArrowLeft size={16}/>Back to stream</a>}
    {error ? <p role="alert">{error} <button className="button button-secondary" onClick={()=>{posts.reload();refresh()}}>Retry</button></p> :
      !rows || (task && !posts.data) ? <p role="status">Loading submissions…</p> :
      task && !post ? <p role="status">This task is no longer available.</p> : <div className={post?'task-columns':undefined}>
        {post && <Post lab={lab} post={post} detail/>}
        <div className="work-panel">
        {admin && <div className="stream-tools">
          <h2>Submissions</h2>
          <div className="post-types">{[false,true].map(done=>
            <button key={String(done)} aria-pressed={done===reviewed} onClick={()=>setReviewed(done)}>
              {done?'Reviewed':'Pending'} · {work.data.filter(item=>Boolean(item.reviewed)===done).length}
            </button>)}</div>
        </div>}
        {rows.map(item=><Submission key={item.id} item={item} lab={lab} admin={admin} onSaved={refresh}/>)}
        {!rows.length && (admin ? <div className="stream-empty" role="status"><CheckCheck size={30}/>
          <h3>{reviewed?'No reviewed submissions yet':'No submissions waiting for review'}</h3></div> :
          <div className="stream-post"><WorkForm lab={lab} task={task} onSaved={refresh}/></div>)}
        </div>
      </div>}
  </section>
}
