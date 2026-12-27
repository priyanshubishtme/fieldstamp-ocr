import { useState } from 'react'
import { Upload, CircleCheck } from 'lucide-react'

type Kind = 'zip' | 'sheet'
const kinds = ['zip','sheet'] as const
const accepts = {zip: '.zip', sheet: '.xlsx,.xls,.csv'}

function FileArt({zip}: {zip:boolean}) {
  return <svg className="file-art" viewBox="0 0 84 76" aria-hidden="true">
    <defs>
      <linearGradient id={zip?'front':'paper'} x2="0" y2="1">
        <stop stopColor={zip?'#76b6ff':'#51d4a3'}/><stop offset="1" stopColor={zip?'#2572f7':'#0aa473'}/>
      </linearGradient>
    </defs>
    {zip ? <>
      <path fill="#225ce0" d="M8 21Q8 15 14 15H32L40 22H68Q74 22 74 28V58Q74 65 68 65H14Q8 65 8 59Z"/>
      <g transform="rotate(9 48 33)">
        <rect x="26" y="9" width="44" height="37" rx="4" fill="white" stroke="#c5dcff"/>
        <rect x="30" y="13" width="36" height="27" rx="2" fill="#cbe6ff"/>
        <circle cx="39" cy="20" r="3.6" fill="#ffb94b"/>
        <path d="M30 33L40 25 46 29 55 19 66 30V40H30Z" fill="#579afa"/>
      </g>
      <path d="M5 37Q4 32 10 32H73Q79 32 78 38L74 60Q73 66 67 66H16Q10 66 9 60Z" fill="url(#front)" stroke="#448eff"/>
      <g fill="white"><path d="M39 32h4v4h-4zm4 4h4v4h-4zm-4 4h4v4h-4zm4 4h4v4h-4z"/>
      <rect x="38" y="49" width="10" height="11" rx="3"/><rect x="41" y="54" width="4" height="3" rx="1" fill="#4989f8"/></g>
    </> : <>
      <rect x="23" y="13" width="48" height="56" rx="6" transform="rotate(10 47 41)" fill="#b7eed9"/>
      <path d="M20 13Q20 7 26 7H53L67 21V60Q67 66 61 66H26Q20 66 20 60Z" fill="url(#paper)" stroke="#13ac7f"/>
      <path d="M53 7V17Q53 21 57 21H67" fill="#c3ffea"/>
      <g fill="none" stroke="white" strokeWidth="2.3"><rect x="30" y="29" width="27" height="25" rx="2.5"/>
      <path d="M30 37H57M30 45H57M40 29V54"/></g>
      <rect x="9" y="39" width="25" height="25" rx="4" fill="#08794d"/>
      <path d="M17 45L26 58M26 45L17 58" stroke="white" strokeWidth="3"/>
    </>}
  </svg>
}

export function UploadStrip({ upload, files, disabled }: {
  upload: (kind: Kind, file: File) => void
  files: Partial<Record<Kind,string>>
  disabled: boolean
}) {
  const [dragging,setDragging] = useState<Kind>()
  return <fieldset disabled={disabled} className="imports">
    {kinds.map(kind => {
      const zip = kind === 'zip'
      const title = zip ? 'Original Photos ZIP' : 'Correction Excel Sheet'
      return <label key={kind} className={'dropzone ' + (dragging === kind ? 'drag ' : '') + (files[kind] ? 'ready' : '')}
        onDragOver={e => { e.preventDefault(); if (!disabled) setDragging(kind) }}
        onDragLeave={() => setDragging(undefined)}
        onDrop={e => {
          e.preventDefault()
          setDragging(undefined)
          const file = e.dataTransfer.files[0]
          if (!disabled && file) upload(kind, file)
        }}>
        <input type="file" className="sr-only" aria-label={title} accept={accepts[kind]}
          onChange={e => {const file = e.target.files?.[0]; if (file) upload(kind, file); e.target.value = ''}}/>
        <FileArt zip={zip}/>
        <span className="min-w-0">
          <strong>{title}</strong>
          <span className="block truncate">{files[kind] ? <>{files[kind]} · <b>Replace</b></> : <>Drag &amp; drop or <b>browse files</b></>}</span>
          <small>{zip ? '.zip containing JPEG photos' : '.xlsx, .xls, or .csv'}</small>
        </span>
        <span className="upload-icon">{files[kind] ? <CircleCheck/> : <Upload/>}</span>
      </label>
    })}
  </fieldset>
}
