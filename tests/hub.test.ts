import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { and,eq } from 'drizzle-orm';
import { actionHistory, centres, entries, grants, organisations, users } from '../server/db/schema.js';
import { connectDemo } from '../server/db/connection.js';
import { demoSubject,seedDemo } from '../server/db/seed.js';
import { createApp } from '../server/app.js';
import { canManage,canWrite,centreScope,loadActor } from '../server/permissions.js';
import { normalisedMetric } from '../server/integrations/contracts.js';
import { addDays,currentPeriod,dateWindow,defaultPeriod,fiscalYear,fortnight,singaporeToday,tabs } from '../shared/reporting.js';

const origin='http://127.0.0.1:5173';
let connection:Awaited<ReturnType<typeof connectDemo>>;
let server:Server;
let url:string;

beforeAll(async()=>{
  connection=await connectDemo(true);
  await seedDemo(connection.db);
  server=createServer(createApp(connection.db,{demo:true,actorSubject:demoSubject,allowedOrigins:[origin]}));
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  if(!address||typeof address==='string') throw new Error('Expected a port.');
  url='http://127.0.0.1:'+address.port;
},30000);
afterAll(async()=>{
  if(server) await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  if(connection) await connection.close();
});

async function call(path:string,method='GET',body?:unknown,requestOrigin=origin) {
  const response=await fetch(url+'/api'+path,{method,headers:{origin:requestOrigin,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json()};
}

describe('reporting dates',()=>{
  it('uses Singapore midnight and anchored fortnights across calendar years',()=>{
    expect(singaporeToday(new Date('2026-11-25T16:01:00Z'))).toBe('2026-11-26');
    expect(fortnight('2025-12-31','2026-01-05')).toEqual({start:'2025-12-22',end:'2026-01-04'});
    expect(fiscalYear('2026-03-31',4)).toBe(2025);
    expect(dateWindow('next-two-weeks',{start:'2026-02-15',end:'2026-02-28'})).toEqual({start:'2026-03-01',end:'2026-03-14'});
    expect(dateWindow('next-three-months',{start:'2026-01-16',end:'2026-01-30'})).toEqual({start:'2026-01-31',end:'2026-04-29'});
  });
  it('upgrades the existing Week 1 and centre data without replacing record IDs',async()=>{
    const db=new PGlite('memory://');
    const migrate=async(name:string)=>db.exec(await readFile(new URL(`../migrations/${name}.sql`,import.meta.url),'utf8'));
    try {
      await migrate('0000_productive_robin_chapel');
      await migrate('0001_silent_aqueduct');
      const {rows:[org]}=await db.query<{id:string}>("insert into organisations (name) values ('Test hub') returning id");
      const {rows:[bb]}=await db.query<{id:string}>("insert into centres (org_id,code,name) values ($1,'GLOWBB','GLOW BB') returning id",[org.id]);
      await db.query("insert into centres (org_id,code,name) values ($1,'SEENBB','SEEN BB')",[org.id]);
      const {rows:[week]}=await db.query<{id:string}>("insert into reporting_periods (org_id,name,kind,start,\"end\") values ($1,'week 1','Fortnightly','2026-11-27','2026-12-25') returning id",[org.id]);
      await db.query("insert into reporting_periods (org_id,name,kind,start,\"end\") values ($1,'2026 Financial Year','Financial year','2026-04-01','2027-03-31')",[org.id]);
      await db.query("insert into report_entries (org_id,centre_id,period_id,kind,title,category,status,date) values ($1,$2,$3,'practice','Preserved practice','Outreach','Good practice','2026-12-01')",[org.id,bb.id,week.id]);
      await migrate('0002_staff_reporting');
      const {rows:dates}=await db.query<{id:string;name:string;kind:string;start:string;end:string}>('select id,name,kind,start::text,"end"::text from reporting_periods');
      expect(currentPeriod(dates,'2026-12-09')).toEqual({id:week.id,name:'Week 1',kind:'Custom',start:'2026-11-27',end:'2026-12-25'});
      expect(defaultPeriod(dates,'2026-12-09')).toEqual(dates.find(period=>period.kind==='Financial year'));
      expect((await db.query('select code,area from centres order by code')).rows).toEqual([
        {code:'GLOWBB',area:'Bukit Batok'},{code:'GLOW_NY',area:'Nanyang'},{code:'SEENBB',area:'Bukit Batok'},{code:'SEEN_NY',area:'Nanyang'}
      ]);
      expect((await db.query('select centre_id,period_id,title from report_entries')).rows).toEqual([{centre_id:bb.id,period_id:week.id,title:'Preserved practice'}]);
    } finally { await db.close(); }
  },30000);
});
describe('integration contract',()=>{
  it('accepts explicitly reported zero and rejects missing values and inverted bounds',()=>{
    const input={externalId:'external-1',centreAlias:'CENTRE',metricKey:'occurrences.scheduled',periodStart:'2026-01-01',periodEnd:'2026-01-14',value:'0',unit:'sessions',dimensions:{},methodology:'Count of scheduled occurrences.',sourceUpdatedAt:'2026-02-01T00:00:00Z',schemaVersion:1};
    expect(normalisedMetric.safeParse(input).success).toBe(true);
    expect(normalisedMetric.safeParse({...input,value:undefined}).success).toBe(false);
    expect(normalisedMetric.safeParse({...input,periodEnd:'2025-01-14'}).success).toBe(false);
  });
});
describe('database and API',()=>{
  it('provides thirteen routes and creates a shared development with a single ID',async()=>{
    const {data:workspace}=await call('/workspace');
    const first=workspace.periods[0];
    expect(tabs).toHaveLength(13);
    for (const tab of tabs) expect((await call("/reports/"+tab.id+"?periodId="+first.id)).status).toBe(200);
    const centre=workspace.centres[0].id;
    const input={centreId:centre,periodId:first.id,kind:'development',title:'New partnership',category:'Partner meeting',status:'Planned',date:addDays(first.end,2),dueDate:null,details:{description:'Discuss a shared programme.',highlight:true}};
    const saved=await call('/entries','POST',input);
    expect(saved.status).toBe(201);
    for(const tab of ['next-two-weeks','next-three-months']){
      const {status,data}=await call('/reports/'+tab+'?periodId='+first.id);
      expect(status).toBe(200);
      expect(data.rows.some((row:{id:string})=>row.id===saved.data.id)).toBe(true);
    }
    const recent=await call('/reports/recent-developments?periodId='+first.id);
    expect(recent.data.rows.some((row:{id:string})=>row.id===saved.data.id)).toBe(false);
    expect((await call('/entries/'+saved.data.id,'PATCH',{archived:true})).status).toBe(200);
    const archived=await call('/reports/next-two-weeks?archived=true&periodId='+first.id);
    expect(archived.data.rows.some((row:{id:string})=>row.id===saved.data.id)).toBe(true);
  });
  it('validates conclusions, carries open actions forward, and records completion history',async()=>{
    const {data:workspace}=await call('/workspace');
    const [current,previous]=workspace.periods;
    const common={centreId:workspace.centres[0].id,periodId:previous.id,tab:'kpi-performance'};
    expect((await call('/conclusions','POST',{...common,type:'For information only',summary:' '})).status).toBe(400);
    expect((await call('/conclusions','POST',{...common,type:'For information only',summary:'Summary'},'https://elsewhere.example')).status).toBe(403);
    const saved=await call('/conclusions','POST',{...common,type:'Discussion and action required',observation:'Evidence needs confirmation',evidence:'Reviewed count sheet',implications:'Wait before reporting',recommendation:'Confirm count sheet',owner:'Review team',priority:'High',dueDate:current.end});
    expect(saved.status).toBe(201);
    const {data}=await call('/actions?periodId='+current.id+'&owner=review&priority=High');
    const row=data.rows.find((item:{conclusionId:string})=>item.conclusionId===saved.data.id);
    expect(row.carriedForward).toBe(true);
    expect((await call('/actions/'+row.id,'PATCH',{status:'Completed',progress:90,evidence:''})).status).toBe(400);
    expect((await call('/actions/'+row.id,'PATCH',{status:'Completed',progress:100,evidence:'Validated total with team'})).status).toBe(200);
    expect(await connection.db.select().from(actionHistory).where(eq(actionHistory.actionId,row.id))).toHaveLength(2);
    expect((await call('/actions?periodId='+current.id+'&status=All+actions&owner=review')).data.rows).toHaveLength(0);
  });
  it('scopes role and centre access to the actor organisation and grants',async()=>{
    const db=connection.db;
    const admin=await loadActor(db,demoSubject);
    const [ownCentre,otherCentre]=admin.centres;
    const [foreignOrg]=await db.insert(organisations).values({name:'Other organisation'}).returning();
    const [foreignCentre]=await db.insert(centres).values({orgId:foreignOrg.id,name:'Foreign centre',code:'FOREIGN'}).returning();
    const [staff]=await db.insert(users).values({orgId:admin.orgId,subject:'scoped-staff',name:'Scoped staff',role:'centre_staff'}).returning();
    await db.insert(grants).values({orgId:admin.orgId,centreId:ownCentre.id,userId:staff.id});
    await expect(db.insert(grants).values({orgId:admin.orgId,centreId:foreignCentre.id,userId:staff.id})).rejects.toThrow();
    const actor=await loadActor(db,staff.subject);
    expect(actor.centres.map((row:{id:string})=>row.id)).toEqual([ownCentre.id]);
    expect(await db.select().from(entries).where(centreScope(actor,entries,otherCentre.id))).toHaveLength(0);
    expect(await db.select().from(entries).where(and(centreScope(actor,entries),eq(entries.centreId,foreignCentre.id)))).toHaveLength(0);
    expect(canWrite(actor.role)).toBe(true);
    expect(canManage(actor.role)).toBe(false);
    expect(canWrite('restricted_viewer')).toBe(false);
    expect(canWrite('hq_viewer')).toBe(false);
  });
  it('edits and deletes centres and periods while preserving linked records',async()=>{
    const centre=await call('/admin/centres','POST',{name:'Correction centre',code:'FIX_ME',area:'Nanyang'});
    expect(centre.status).toBe(201);
    const centrePath='/admin/centres/'+centre.data.id;
    expect((await call(centrePath,'PATCH',{name:'Corrected centre',code:'FIX_ME',area:'Bukit Batok'})).data.area).toBe('Bukit Batok');
    const input={name:'week 99',kind:'Fortnightly',start:'2026-11-27',end:'2026-12-25'};
    expect((await call('/admin/periods','POST',input)).status).toBe(400);
    const period=await call('/admin/periods','POST',{...input,kind:'Custom'});
    expect(period.data.name).toBe('Week 99');
    const periodPath='/admin/periods/'+period.data.id;
    expect((await call(periodPath,'PATCH',{...input,kind:'Custom',name:'Corrected period'})).data.name).toBe('Corrected period');
    const saved=await call('/entries','POST',{centreId:centre.data.id,periodId:period.data.id,kind:'practice',title:'Retained',category:'HSAR',status:'Good practice',date:input.start,dueDate:null,details:{description:'Retain this underlying record'}});
    expect(saved.status).toBe(201);
    expect((await call(centrePath,'DELETE')).status).toBe(200);
    expect((await call(periodPath,'DELETE')).status).toBe(200);
    const {data:workspace}=await call('/workspace');
    expect(workspace.centres.map((item:{id:string})=>item.id)).not.toContain(centre.data.id);
    expect(workspace.periods.map((item:{id:string})=>item.id)).not.toContain(period.data.id);
    expect((await call('/reports/good-practices?periodId='+period.data.id)).status).toBe(404);
    expect(await connection.db.select().from(entries).where(eq(entries.id,saved.data.id))).toHaveLength(1);
  });
  it('scopes manual records by area and edits and deletes KPI, participant and manpower figures',async()=>{
    const {data:workspace}=await call('/workspace');
    const [period]=workspace.periods;
    const bb=workspace.centres.find((centre:{code:string})=>centre.code==='GLOW_BB');
    const ny=workspace.centres.find((centre:{code:string})=>centre.code==='SEEN_NY');
    const input={kind:'manual',periodId:period.id,date:period.start,dueDate:null};
    const kpi={...input,tab:'kpi-performance',centreId:bb.id,title:'Sessions',category:'KPI',details:{actual:'0',target:'25',unit:'sessions'}};
    const created=await call('/entries','POST',kpi);
    expect(created.status).toBe(201);
    expect((await call('/entries','POST',kpi)).status).toBe(409);
    const path='/entries/'+created.data.id;
    expect((await call(path,'PATCH',{...kpi,details:{...kpi.details,actual:'20'}})).data.details.actual).toBe('20');
    expect((await call('/entries','POST',{...kpi,centreId:ny.id})).status).toBe(201);
    const reportPath='/reports/kpi-performance?periodId='+period.id;
    expect((await call(reportPath+'&area=Bukit+Batok')).data.manual.map((row:{centreId:string})=>row.centreId)).toEqual([bb.id]);
    expect((await call(reportPath+'&area=Nanyang')).data.manual.map((row:{centreId:string})=>row.centreId)).toEqual([ny.id]);
    expect((await call(path,'DELETE')).status).toBe(200);
    expect((await call(reportPath+'&area=Bukit+Batok')).data.manual).toHaveLength(0);
    expect((await call(path,'PATCH',kpi)).status).toBe(404);
    expect((await call('/entries','POST',{...kpi,details:{target:'25',unit:'sessions'}})).status).toBe(201);
    expect((await call('/entries','POST',{...kpi,title:'Empty metric',details:{unit:'sessions'}})).status).toBe(400);
    const examples=[
      {tab:'participant-profiles',category:'Centre totals',title:'Centre totals',details:{registered:'30',unique:'12',new:'3',returning:'9'}},
      {tab:'manpower',category:'Staffing',title:'Facilitator',details:{onDuty:'2',establishment:'4',actual:'3',vacancies:'1'}},
      {tab:'manpower',category:'Leave',title:'Annual leave',dueDate:period.end,details:{role:'Facilitator',count:'1'}},
      {tab:'health-data',category:'MMSE',title:'MMSE',details:{average:'27.5',unit:'points'}}
    ];
    for (const item of examples) {
      const record={...input,centreId:ny.id,...item};
      const saved=await call('/entries','POST',record);
      expect(saved.status).toBe(201);
      const entryPath='/entries/'+saved.data.id;
      expect((await call(entryPath,'PATCH',record)).status).toBe(200);
      expect((await call(entryPath,'DELETE')).status).toBe(200);
    }
  });
  it('seeds verified FY2026 area totals for KPI, participant and fitness cards',async()=>{
    const {data:workspace}=await call('/workspace');
    const fy=workspace.periods.find((period:{name:string})=>period.name==='2026 Financial Year');
    expect(fy).toBeDefined();
    expect(fy.start).toBe('2026-04-01');
    expect(fy.end).toBe('2027-03-31');
    const kpi=await call('/reports/kpi-performance?periodId='+fy.id);
    expect(kpi.status).toBe(200);
    expect(kpi.data.manual).toHaveLength(8);
    const programmes=kpi.data.manual.filter((row:{title:string})=>row.title.startsWith('Programmes'));
    expect(programmes.map((row:{details:{actual:string}})=>row.details.actual).sort()).toEqual(['1267','957']);
    // No target was invented for any seeded KPI.
    expect(kpi.data.manual.every((row:{details:{target?:string}})=>row.details.target===undefined)).toBe(true);
    const participants=await call('/reports/participant-profiles?periodId='+fy.id);
    expect(participants.data.manual).toHaveLength(2);
    expect(participants.data.manual.map((row:{details:{unique:string}})=>row.details.unique).sort()).toEqual(['1983','2696']);
    const fitness=await call('/reports/fitness?periodId='+fy.id);
    expect(fitness.data.manual).toHaveLength(4);
    expect(fitness.data.manual.map((row:{details:{actual:string}})=>row.details.actual).sort())
      .toEqual(['1983','2696','65238','76069']);
  });
  it('updates a linked action and retains it after deleting its conclusion, and manages direct actions',async()=>{
    const {data:workspace}=await call('/workspace');
    const input={centreId:workspace.centres[0].id,periodId:workspace.periods[0].id,tab:'manpower',
      type:'Discussion and action required',observation:'Review staffing',evidence:'Roster',implications:'Staffing cover',recommendation:'Check availability',owner:'Coordinator',priority:'Normal',dueDate:workspace.periods[0].end};
    const saved=await call('/conclusions','POST',input);
    expect(saved.status).toBe(201);
    expect((await call('/conclusions/'+saved.data.id,'PATCH',{...input,owner:'Centre lead'})).status).toBe(200);
    const {data:linked}=await call('/actions?tab=manpower');
    expect(linked.rows[0].owner).toBe('Centre lead');
    expect((await call('/entries/'+saved.data.id,'DELETE')).status).toBe(200);
    expect((await call('/reports/manpower?periodId='+input.periodId)).data.conclusions).toHaveLength(0);
    expect((await call('/actions?tab=manpower')).data.rows[0]).toMatchObject({id:linked.rows[0].id,conclusionId:null});
    const direct=await call('/actions','POST',{centreId:input.centreId,periodId:input.periodId,tab:'training',description:'Check attendance',owner:'Lead',priority:'Normal',dueDate:input.dueDate});
    expect(direct.status).toBe(201);
    const path='/actions/'+direct.data.id;
    expect((await call(path,'PATCH',{status:'Completed',progress:100,evidence:'Reviewed'})).status).toBe(200);
    expect((await call(path,'DELETE')).status).toBe(200);
    expect((await call('/actions?tab=training&status=All+actions')).data.rows).toHaveLength(0);
  });
  it.each([
    ['practice','good-practices','Outreach','Good practice',{description:'Observation'}],
    ['development','recent-developments','Other','Planned',{description:'Milestone'}],
    ['training','training','Core training','Scheduled',{description:'Training objective'}],
    ['logistics','logistics','Maintenance','Submitted',{description:'Reason',quantity:'1',estimate:'12.50'}]
  ])('edits and deletes %s records',async(kind,tab,category,status,details)=>{
    const {data:workspace}=await call('/workspace');
    const [period]=workspace.periods;
    const centre=workspace.centres.find((item:{code:string})=>item.code==='GLOW_NY');
    const input={centreId:centre.id,periodId:period.id,kind,title:'Original title',category,status,date:period.start,dueDate:null,details};
    const saved=await call('/entries','POST',input);
    expect(saved.status).toBe(201);
    const path='/entries/'+saved.data.id;
    expect((await call(path,'PATCH',{...input,title:'Corrected title'})).status).toBe(200);
    const report='/reports/'+tab+'?periodId='+period.id+'&centreId='+centre.id;
    const listed=(await call(report)).data;
    expect(listed.rows[0].title).toBe('Corrected title');
    if (kind==='logistics') expect(listed.totals).toEqual([{status:'Submitted',count:1,estimate:'12.50',actual:null}]);
    expect((await call(path,'DELETE')).status).toBe(200);
    expect((await call(report)).data.rows).toHaveLength(0);
  });
});
