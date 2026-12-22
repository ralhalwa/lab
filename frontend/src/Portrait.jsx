import React, {useState} from 'react'
import {Mars, Venus, NonBinary} from 'lucide-react'

export default function Portrait({user,photo,gender,cohort,pending}) {
  const name = [user.firstName,user.lastName].filter(Boolean).join(' ')
  const initials = name ? name.split(/\s+/).map(word=>word[0]).slice(0,2).join('') : user.login?.slice(0,2)
  const Icon = {male:Mars,female:Venus,other:NonBinary}[gender]
  const [failed,setFailed] = useState(null)
  return <section className="portrait">
    <h2>Identity</h2>
    <div className="poster-body">
      <div className="poster-art">
        <b aria-hidden="true">{user.login || 'REBOOT01'}</b>
          <div className="portrait-ring">
            {photo && failed !== photo
              ? <img src={photo} onError={()=>setFailed(photo)} alt="Profile"/>
              : <span>{initials || '—'}</span>}
            {Icon && <i role="img" aria-label={gender}><Icon size={21}/></i>}
          </div>
      </div>
      <div className="poster-text">
        <h3>{name || user.login || 'Profile unavailable'}</h3>
        {user.login && <p>@{user.login}</p>}
      </div>
      <span className="poster-tab">{pending ? 'Loading cohort…' : cohort ? 'Cohort ' + cohort : 'Cohort unavailable'}</span>
    </div>
  </section>
}
