import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { authorize, recordAudit } from "./permissions";
import { blankUnit } from "./seed";
import { isDemo, readStore, transact } from "./store";
import { DomainError, type AdminRecord, type Data, type Outbox, type Role, type State, type UnitType } from "./types";

function invalid(message: string): never { throw new DomainError(400, "INVALID_INPUT", message); }
function conflict(message: string): never { throw new DomainError(409, "CONFLICT", message); }
function forbidden(): never { throw new DomainError(403, "FORBIDDEN", "This action requires platform administrator access."); }
function fields(d: Data, names: string[]) {
  if (Object.keys(d).some(k => !names.includes(k))) invalid("Unexpected field.");
}
function text(d: Data, key: string, max = 160) {
  const v = d[key];
  if(typeof v !== "string" || !v.trim() || v.length > max || /[\u0000-\u001f]/.test(v)) invalid("Invalid " + key + ".");
  return v.trim();
}
function flag(d: Data,key: string) {
  if (typeof d[key] !== "boolean") invalid("Invalid " + key + ".");
  return d[key] as boolean;
}
function email(d: Data,key: string) {
  const v = text(d,key,254).toLowerCase();
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(v)) invalid("Enter a valid work email.");
  return v;
}
const keyFor=(value:string)=>createHash("sha256").update(value.normalize("NFKC").trim().toLowerCase()).digest("hex").slice(0,20);
const now=()=>new Date().toISOString();
function admin(state: State,userId: string) {
  if (authorize(state,userId).role !== "platform_admin") forbidden();
}
function find<T extends {id:string}>(rows:T[],id:string):T {
  const row=rows.find(r=>r.id===id);
  if(!row) throw new DomainError(404,"NOT_FOUND","The record could not be found.");
  return row;
}

type ImportRow = {facilityId:string; branch:string; name:string; area:string; branchId:string; hospitalId:string};
function previewImport(state:State,d:Data,userId:string) {
  fields(d,["source","rows"]);
  const source=text(d,"source",240);
  if(!Array.isArray(d.rows) || d.rows.length<1 || d.rows.length>100) invalid("Submit between 1 and 100 directory rows.");
  const rows:ImportRow[]=[], errors:{row:number;message:string}[]=[], duplicates:number[]=[];
  const seen=new Set(state.units.map(u=>u.hospitalId+"|"+u.branchId));
  for(const [index,value] of d.rows.entries()) {
    try {
      if (!value || typeof value !== "object" || Array.isArray(value)) invalid("Each row must be an object.");
      const entry=value as Data;
      fields(entry,["facilityId","branch","name","area"]);
      const facilityId=text(entry,"facilityId",80), branch=text(entry,"branch",100);
      const hospitalId="registry-"+keyFor(facilityId), branchId="branch-"+keyFor(facilityId+"/"+branch);
      const row={facilityId,branch,hospitalId,branchId,name:text(entry,"name",150),area:text(entry,"area",100)};
      if (seen.has(hospitalId+"|"+branchId)) duplicates.push(index+1);
      else {seen.add(hospitalId+"|"+branchId);rows.push(row);}
    } catch(e) { errors.push({row:index+1,message:e instanceof DomainError ? e.message : "Invalid row."}); }
  }
  const review={id:randomUUID(),source,rows,errors,duplicates,status:"preview",createdAt:now(),createdBy:userId};
  state.imports.push(review);
  recordAudit(state,userId,null,"import.preview",{id:review.id,accepted:rows.length,invalid:errors.length,duplicate:duplicates.length});
  return review;
}
function publishImport(state:State,d:Data,userId:string) {
  fields(d,["id"]);
  const review=find(state.imports,text(d,"id"));
  if(review.status==="published") return {id:review.id,status:"published"};
  if (!Array.isArray(review.rows) || !review.rows.length || !Array.isArray(review.errors) || review.errors.length) invalid("Correct invalid rows and preview a new import before publishing.");
  let added=0;
  for(const row of review.rows as ImportRow[]) {
    if(state.units.some(u=>u.hospitalId===row.hospitalId && u.branchId===row.branchId)) continue;
    const id="unit-"+keyFor(row.hospitalId+"/"+row.branchId);
    const unit=blankUnit(id,row.hospitalId,row.branchId);
    Object.assign(unit,{hospitalName:row.name,branch:row.branch,area:row.area,demo:isDemo()});
    state.units.push(unit);added++;
  }
  Object.assign(review,{status:"published",reviewedBy:userId,reviewedAt:now(),added});
  recordAudit(state,userId,null,"import.publish",{id:review.id,added});
  return {id:review.id,status:"published",added};
}
function saveSeo(state:State,d:Data,userId:string) {
  fields(d,["id","unitId","locale","slug","title","description","image","published","indexable"]);
  const unit=find(state.units,text(d,"unitId"));
  const locale=text(d,"locale",2);
  if(!["en","bn"].includes(locale)) invalid("Choose a supported language.");
  const slug=text(d,"slug",90);
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) invalid("Use lowercase letters, digits and single hyphens for the slug.");
  const title=text(d,"title",100), description=text(d,"description",280);
  const image=d.image==="" || d.image===undefined ? "" : text(d,"image",180);
  if(image && !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:png|webp|jpe?g|avif)$/i.test(image)) invalid("Use a same-site image path.");
  const published=flag(d,"published"), indexable=flag(d,"indexable") && published && !unit.demo;
  if (published && !unit.approved) conflict("Verify the facility before publishing its page.");
  const current=state.seo.find(x=>x.unitId===unit.id && x.locale===locale);
  if(d.id && (!current || d.id!==current.id)) conflict("The selected page has changed.");
  const occupied=state.seo.some(x=>x.unitId!==unit.id && x.locale===locale && x.slug===slug)
    || state.units.some(u=>u.hospitalId!==unit.hospitalId && u.slug===slug)
    || state.redirects.some(r=>r.locale===locale && r.from===slug && r.unitId!==unit.id);
  if(occupied) conflict("This slug is already assigned.");
  const previous=current?.published ? String(current.slug) : unit.slug;
  if(published && previous!==slug) {
    state.redirects=state.redirects.filter(r=>!(r.locale===locale && r.unitId===unit.id && r.from===slug));
    for(const r of state.redirects.filter(x=>x.unitId===unit.id && x.locale===locale)) r.to=slug;
    if(!state.redirects.some(r=>r.locale===locale && r.from===previous)) state.redirects.push({id:randomUUID(),unitId:unit.id,locale,from:previous,to:slug});
  }
  const record={id:current?.id ?? randomUUID(),unitId:unit.id,locale,slug,title,description,image,published,indexable,updatedAt:now()};
  if(current) Object.assign(current,record);else state.seo.push(record);
  recordAudit(state,userId,unit.id,"seo.save",{id:record.id,locale,published,indexable});
  return record;
}
function staffScope(state:State,userId:string,d:Data) {
  if(!Array.isArray(d.unitIds) || !d.unitIds.length || d.unitIds.length>100 || !d.unitIds.every(id=>typeof id==="string")) invalid("Assign at least one unit.");
  const units=[...new Set(d.unitIds as string[])].map(id=>{authorize(state,userId,id,true);return find(state.units,id);});
  if(units.some(u=>u.hospitalId!==units[0].hospitalId)) invalid("All assigned units must belong to one hospital.");
  if(d.role!=="unit_staff" && d.role!=="hospital_admin") invalid("Choose a hospital role.");
  return {hospitalId:units[0].hospitalId,unitIds:units.map(u=>u.id),role:d.role as Role};
}
function invite(state:State,d:Data,userId:string) {
  fields(d,["email","role","unitIds"]);
  const address=email(d,"email");
  const scope=staffScope(state,userId,d);
  if(!isDemo() && (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.APP_ORIGIN?.startsWith("https://"))) throw new DomainError(503,"INVITES_UNAVAILABLE","Configure verified invitation delivery before inviting staff.");
  if(state.outbox.some(j=>j.kind==="staff_invite" && j.payload.email===address && ["pending","leased"].includes(j.status))) conflict("An invitation is already queued for this address.");
  const job:Outbox={id:randomUUID(),kind:"staff_invite",unitId:scope.unitIds[0],payload:{email:address,issuer:userId,...scope},attempts:0,status:"pending",createdAt:now(),nextAt:now()};
  state.outbox.push(job);
  recordAudit(state,userId,scope.unitIds[0],"staff.invite",{id:job.id,role:scope.role});
  return {id:job.id,status:"queued"};
}

export async function deliverStaffInvitation(job:Outbox) {
  const state=await readStore(["memberships","units","outbox"]);
  const stored=find(state.outbox,job.id);
  if(stored.kind!=="staff_invite" || stored.status!=="leased") return;
  const issuer=text(stored.payload,"issuer"), address=email(stored.payload,"email");
  staffScope(state,issuer,stored.payload);
  if(state.memberships.some(m=>m.id==="inv-"+job.id)) return;
  let invitedId:string;
  if(isDemo()) invitedId="demo-invited-"+keyFor(address);
  else {
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,secret=process.env.SUPABASE_SERVICE_ROLE_KEY,origin=process.env.APP_ORIGIN;
    if(!url || !secret || !origin?.startsWith("https://")) throw new Error("Invitation provider unavailable.");
    const auth=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(4500)})}});
    const response=await auth.auth.admin.inviteUserByEmail(address,{redirectTo:new URL("/portal?setup=1",origin).href});
    if(response.error || !response.data.user) throw new Error("Invitation delivery needs review.");
    invitedId=response.data.user.id;
  }
  await transact(s=>{
    const current=find(s.outbox,job.id);
    if(current.status!=="leased") return;
    const scope=staffScope(s,issuer,current.payload);
    if(s.memberships.some(m=>m.id==="inv-"+job.id)) return;
    if(s.memberships.some(m=>m.userId===invitedId)) conflict("The invited account already has a membership.");
    s.memberships.push({id:"inv-"+job.id,userId:invitedId,role:scope.role,hospitalId:scope.hospitalId,unitIds:scope.role==="unit_staff" ? scope.unitIds : [],active:true});
    recordAudit(s,issuer,scope.unitIds[0],"staff.provision",{id:job.id,role:scope.role});
  });
}

export function adminCommand(state:State,userId:string,op:string,d:Data): AdminRecord | Data {
  if(op==="claim.submit" || op==="claim") {
    fields(d,["hospitalName","contactEmail","facilityId"]);
    const hospitalName=text(d,"hospitalName"),contactEmail=email(d,"contactEmail"),facilityId=text(d,"facilityId",80);
    if(state.memberships.some(m=>m.userId===userId && !m.active)) throw new DomainError(403,"INACTIVE_MEMBERSHIP","Contact the platform administrator.");
    if(state.claims.some(c=>c.userId===userId && c.status==="pending")) conflict("Your previous claim is awaiting review.");
    const claim={id:randomUUID(),userId,hospitalId:facilityId,message:hospitalName+" · "+contactEmail,status:"pending",createdAt:now()};
    state.claims.push(claim);recordAudit(state,userId,null,"claim.submit",{id:claim.id}); return {id:claim.id,status:claim.status};
  }
  if(op==="report.review") {
    fields(d,["id"]);
    const row=find(state.reports,text(d,"id"));
    authorize(state,userId,row.unitId);row.status="resolved";
    recordAudit(state,userId,row.unitId,op,{id:row.id});return {id:row.id,status:row.status};
  }
  if(op==="staff.invite") return invite(state,d,userId);
  admin(state,userId);
  if(op==="directory.verify") {
    fields(d,["unitId","type","source","attested"]);
    const unit=find(state.units,text(d,"unitId")),source=text(d,"source"),service=text(d,"type");
    if(!["Adult ICU","PICU","NICU","CCU","HDU","Ward","Cabin"].includes(service)) invalid("Choose a supported service.");
    if(d.attested!==true || unit.operational===null || !unit.hospitalName || !unit.branch || !unit.area || !unit.phone) invalid("A checked service, operational capacity and verified admissions phone are required.");
    const verifiedAt=now();unit.approved=true;unit.type=service as UnitType;unit.verifiedOn=verifiedAt;
    unit.fieldVerification={...unit.fieldVerification};
    for(const field of ["type","operational","phone"]) unit.fieldVerification[field]={source,verifiedAt};
    recordAudit(state,userId,unit.id,op,{source,type:unit.type});
    return {id:unit.id,approved:true};
  }
  if(op==="claim.review") {
    fields(d,["id","decision","unitId"]);
    const row=find(state.claims,text(d,"id")),decision=text(d,"decision");
    if(!["approve","reject"].includes(decision)) invalid("Choose an approval decision.");
    if(row.status!=="pending") conflict("This claim has already been reviewed.");
    if(decision==="approve") {
      if(row.userId===userId) conflict("A separate platform administrator must review your claim.");
      const unit=find(state.units,text(d,"unitId"));
      if(!unit.approved) conflict("Confirm the facility’s directory details before granting access.");
      if(state.memberships.some(m=>m.userId===row.userId)) conflict("This account already has a membership. Review it first.");
      state.memberships.push({id:randomUUID(),userId:row.userId,role:"hospital_admin",hospitalId:unit.hospitalId,unitIds:[],active:true});
      row.hospitalId=unit.hospitalId;
    }
    row.status=decision==="approve"?"approved":"rejected";recordAudit(state,userId,null,op,{id:row.id,decision});return {id:row.id,status:row.status};
  }
  if(op==="import.preview") return previewImport(state,d,userId);
  if(op==="import.publish") return publishImport(state,d,userId);
  if(op==="seo.save") return saveSeo(state,d,userId);
  if(op==="job.retry") {
    fields(d,["id"]); const job=find(state.outbox,text(d,"id"));
    if(job.status!=="failed") conflict("Only a failed delivery can be requeued.");
    job.status="pending";job.attempts=0;job.nextAt=now();delete job.leaseToken;
    recordAudit(state,userId,job.unitId,op,{id:job.id});return {id:job.id,status:job.status};
  }
  throw new DomainError(400,"UNKNOWN_ACTION","Unknown workspace action.");
}
