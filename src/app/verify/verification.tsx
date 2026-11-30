"use client";

import { useState } from "react";
import { Brand } from "@/components/Brand";

export default function Verification({token,mode}:{token:string;mode:"verify"|"unsubscribe"|"cancel"}) {
  const [busy,setBusy] = useState(false), [done,setDone] = useState(false), [message,setMessage] = useState("");
  const [manage,setManage] = useState("");
  const [bn,setBn] = useState(false);
  const title = mode === "verify" ? (bn ? "ইমেইল নিশ্চিত করুন" : "Confirm your email") : mode === "unsubscribe" ? (bn ? "সতর্কবার্তা বন্ধ করুন" : "Unsubscribe from alerts") : (bn ? "আবেদন বাতিল করুন" : "Cancel your request");
  async function submit() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/public/"+mode,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Unable to complete this action.");
      setDone(true);
      setMessage(mode === "unsubscribe" ? (bn ? "সতর্কবার্তা বন্ধ করা হয়েছে।" : "Your alert subscription has ended.") : mode === "cancel" ? (bn ? "আপনার আবেদন বাতিল হয়েছে।" : "Your request has been cancelled.") : result.cancelToken ? (bn ? "হাসপাতাল আপনার আবেদনটি পর্যালোচনা করবে।" : "The hospital will review your request. A bed is confirmed only when the hospital accepts it.") : (bn ? "আপনার ইমেইল নিশ্চিত হয়েছে।" : "Your email is confirmed."));
      if (result.unsubscribeToken || result.cancelToken) setManage("/verify?action="+(result.cancelToken ? "cancel" : "unsubscribe")+"&token="+encodeURIComponent(result.cancelToken || result.unsubscribeToken));
    } catch (err) {setMessage(err instanceof Error ? err.message : "Unable to complete this action.");}
    finally {setBusy(false);}
  }
  return <main style={{minHeight:"100svh",display:"grid",placeItems:"center",background:"#edeee8",color:"#20231e",padding:20}} lang={bn?"bn":"en"}>
    <section style={{background:"#fff",padding:"clamp(24px,5vw,52px)",borderRadius:28,maxWidth:520,width:"100%"}}>
      <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}>
        <Brand/>
        <button type="button" onClick={()=>setBn(!bn)} style={{background:"transparent",border:"1px solid #c5c8bf",borderRadius:30,padding:"6px 14px"}}>{bn?"English":"বাংলা"}</button>
      </header>
      <h1 style={{fontSize:34,letterSpacing:"-.04em",margin:"34px 0 12px"}}>{title}</h1>
      {message && <p role="status">{message}</p>}
      {!done && (token ? <button disabled={busy} onClick={submit} style={{background:"#242823",color:"#fff",border:0,borderRadius:32,padding:"12px 22px",cursor:"pointer",margin:"12px 0"}}>{busy?"…":title}</button> : <p>{bn?"সম্পূর্ণ লিংকটি খুলুন।":"Open the complete link from your email."}</p>)}
      {manage && <p><a href={manage}>{bn ? "আপনার পছন্দ পরিচালনা করুন" : "Manage your submission"}</a></p>}
      <p><a href={bn?"/bn":"/"}>{bn ? "বেডের তালিকায় ফিরুন" : "Return to the bed directory"}</a></p>
    </section>
  </main>;
}
