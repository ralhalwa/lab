import React from 'react'
import WaveGrid from './WaveGrid.jsx'

export default function Background({settings}) {
  return (
   <div className="lab-background" aria-hidden="true">
     <WaveGrid {...settings}/>
     <div className="lab-glow lab-glow--mint"/>
     <div className="lab-glow lab-glow--violet"/>
     <div className="lab-glow lab-glow--blue"/>
     <div className="lab-stars">
       <i/><i/><i/><i/><i/><i/>
     </div>
   </div>
  )
}
