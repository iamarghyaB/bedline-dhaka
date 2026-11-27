import assert from "node:assert/strict";
import { test } from "node:test";
import { adminCommand } from "../src/server/admin";
import { demoSeed } from "../src/server/seed";
import { DomainError, type Data } from "../src/server/types";

const rejected = (status:number) => (error:unknown) => error instanceof DomainError && error.status===status;
const registryRow = {facilityId:"REGISTRY-EXAMPLE",branch:"Central",name:"Example facility",area:"Demo area"};

test("directory import previews validation and duplicates and keeps service verification separate",()=>{
  const s=demoSeed();
  const call=(action:string,data:Data)=>adminCommand(s,"demo-platform",action,data);
  const bad=call("import.preview",{source:"Synthetic registry extract",rows:[registryRow,{...registryRow,area:""}]});
  assert.throws(()=>call("import.publish",{id:bad.id}),rejected(400));
  const first=call("import.preview",{source:"Synthetic registry extract",rows:[registryRow,registryRow]});
  assert.equal((first.duplicates as number[]).length,1);
  assert.throws(()=>adminCommand(s,"demo-admin","import.publish",{id:first.id}),rejected(403));
  assert.equal(call("import.publish",{id:first.id}).added,1);
  call("import.publish",{id:first.id});
  const newUnits=s.units.filter(u=>u.hospitalName===registryRow.name);
  assert.equal(newUnits.length,1);
  assert.equal(newUnits[0].approved,false);
  assert.equal(newUnits[0].operational,null);
  assert.throws(()=>call("directory.verify",{unitId:newUnits[0].id,type:"Adult ICU",source:"Signed hospital review",attested:true}),rejected(400));
});

test("SEO edits flatten redirects on rename or reversion and never index synthetic facilities",()=>{
  const s=demoSeed(),unit=s.units[0];
  const save=(slug:string,more:Data={})=>adminCommand(s,"demo-platform","seo.save",{
    locale:"en",unitId:unit.id,title:"Hospital service",description:"Service details confirmed by the hospital.",slug,published:true,indexable:true,image:"/images/hospital.webp",...more});
  assert.equal(save("example-first").indexable,false);
  save("example-second");
  assert.ok(s.redirects.filter(r=>r.unitId===unit.id).every(r=>r.to==="example-second"));
  save(unit.slug);
  assert.ok(s.redirects.every(r=>r.from!==r.to));
  assert.ok(!s.redirects.some(r=>r.from===unit.slug));
  assert.throws(()=>save("external",{image:"//example.test/avatar.png"}),rejected(400));
  assert.throws(()=>save("https://example.test"),rejected(400));
});

test("invitations and report review cannot cross a hospital assignment",()=>{
  const s=demoSeed(),first=s.units[0],other=s.units.find(u=>u.hospitalId!==first.hospitalId)!;
  assert.throws(()=>adminCommand(s,"demo-admin","staff.invite",{email:"staff@example.invalid",role:"unit_staff",unitIds:[other.id]}),rejected(403));
  assert.throws(()=>adminCommand(s,"demo-staff","staff.invite",{email:"staff@example.invalid",role:"unit_staff",unitIds:[first.id]}),rejected(403));
  s.reports.push({id:"demo-report",unitId:other.id,category:"contact",message:"Synthetic report",status:"pending",createdAt:new Date().toISOString()});
  assert.throws(()=>adminCommand(s,"demo-staff","report.review",{id:"demo-report"}),rejected(403));
  assert.equal(s.reports[0].status,"pending");
});

test("verified claimant receives membership only after explicit independent platform review",()=>{
  const s=demoSeed();
  const request=adminCommand(s,"verified-caller","claim.submit",{hospitalName:"Synthetic facility",facilityId:"example-facility-id",contactEmail:"work@example.invalid"});
  assert.ok(!s.memberships.some(m=>m.userId==="verified-caller"));
  assert.throws(()=>adminCommand(s,"demo-admin","claim.review",{id:request.id,unitId:s.units[0].id,decision:"approve"}),rejected(403));
  adminCommand(s,"demo-platform","claim.review",{id:request.id,unitId:s.units[0].id,decision:"approve"});
  const added=s.memberships.find(m=>m.userId==="verified-caller")!;
  assert.equal(added.role,"hospital_admin");
  assert.equal(added.hospitalId,s.units[0].hospitalId);
  assert.throws(()=>adminCommand(s,"demo-platform","claim.review",{id:request.id,decision:"reject"}),rejected(409));
});
