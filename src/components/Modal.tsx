'use client';
import {useEffect, useRef} from 'react';
import {X} from 'lucide-react';
export function Modal({children, title, onClose, closeLabel='Close'}:{children:React.ReactNode; title:string; onClose:()=>void; closeLabel?:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=dialog.current; const last=document.activeElement;d?.showModal();return()=>{d?.close();if(last instanceof HTMLElement)last.focus()};},[]);
  return <dialog ref={dialog} className="dialog" aria-label={title} onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget){const box=e.currentTarget.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)onClose()}}}>
    <header className="dialog-head"><h2>{title}</h2><button className="round" aria-label={closeLabel} onClick={onClose}><X size={17}/></button></header>{children}
  </dialog>;
}
