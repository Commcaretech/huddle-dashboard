import { eq } from 'drizzle-orm';
import { organisations, centres, periods, users, settings, entries } from './schema.js';
import { addDays, fortnight, singaporeToday } from '../../shared/reporting.js';

import { workspaceSubject } from '../config.js';

export const demoSubject = 'local-synthetic-demo';
const demoId = '00000000-0000-4000-8000-000000000001';

export async function seedDemo(db) {
  const dates = fortnight(singaporeToday(), '2026-01-05');
  await db.transaction(async tx => {
    const [org] = await tx.insert(organisations).values({id:demoId,name:'Community Care'}).onConflictDoNothing().returning();
    if (!org) return;
    await tx.insert(settings).values({ orgId:demoId });
    await tx.insert(users).values({orgId:demoId,subject:demoSubject,name:'Demo administrator',role:'hq_admin'});
    const [nanyang, bukitBatok] = await tx.insert(centres).values([
      {orgId:demoId,code:'SEEN_NY',name:'SEEN Nanyang',area:'Nanyang'},
      {orgId:demoId,code:'GLOW_BB',name:'GLOW Bukit Batok',area:'Bukit Batok'},
      {orgId:demoId,code:'GLOW_NY',name:'GLOW Nanyang',area:'Nanyang'},
      {orgId:demoId,code:'SEEN_BB',name:'SEEN Bukit Batok',area:'Bukit Batok'}
    ]).returning();
    const [period] = await tx.insert(periods).values([
      {orgId:demoId,name:'Current fortnight',kind:'Fortnightly',...dates},
      {orgId:demoId,name:'Previous fortnight',kind:'Fortnightly',start:addDays(dates.start,-14),end:addDays(dates.start,-1)}
    ]).returning();
    // Verified ESGHub figures, FY2026 to 7 Dec 2026, people counted once for
    // the year. They are area totals, not single-centre figures, so they are
    // filed under one centre per area and labelled as area totals in the
    // title. No KPI targets exist in any source, so target is left blank.
    const [fyPeriod] = await tx.insert(periods).values([
      {orgId:demoId,name:'2026 Financial Year',kind:'Financial year',start:'2026-04-01',end:'2027-03-31'}
    ]).returning();
    const fy = {orgId:demoId,periodId:fyPeriod.id,archived:false,kind:'manual',date:'2026-12-07',dueDate:null};
    // Nanyang rows are filed under GLOW Nanyang, the same centre the sample
    // CSV uses, so loading the sample over the seeded figures updates them
    // instead of duplicating them.
    const glowNy = (await tx.select().from(centres).where(eq(centres.orgId, demoId))).find(centre => centre.code === 'GLOW_NY');
    await tx.insert(entries).values([
      {...fy,centreId:bukitBatok.id,status:'kpi-performance',category:'KPI',title:'Programmes (Bukit Batok area total)',details:{actual:'1267',unit:'programmes'}},
      {...fy,centreId:bukitBatok.id,status:'kpi-performance',category:'KPI',title:'Attendance entries (Bukit Batok area total)',details:{actual:'65238',unit:'entries'}},
      {...fy,centreId:bukitBatok.id,status:'kpi-performance',category:'KPI',title:'Unique people (Bukit Batok area total)',details:{actual:'2696',unit:'people'}},
      {...fy,centreId:bukitBatok.id,status:'kpi-performance',category:'KPI',title:'Volunteer hours (Bukit Batok area total)',details:{actual:'13584.9',unit:'hours'}},
      {...fy,centreId:glowNy.id,status:'kpi-performance',category:'KPI',title:'Programmes (Nanyang area total)',details:{actual:'957',unit:'programmes'}},
      {...fy,centreId:glowNy.id,status:'kpi-performance',category:'KPI',title:'Attendance entries (Nanyang area total)',details:{actual:'76069',unit:'entries'}},
      {...fy,centreId:glowNy.id,status:'kpi-performance',category:'KPI',title:'Unique people (Nanyang area total)',details:{actual:'1983',unit:'people'}},
      {...fy,centreId:glowNy.id,status:'kpi-performance',category:'KPI',title:'Volunteer hours (Nanyang area total)',details:{actual:'12981',unit:'hours'}},
      {...fy,centreId:bukitBatok.id,status:'participant-profiles',category:'Centre totals',title:'Centre totals (Bukit Batok area total)',details:{unique:'2696',attendance:'65238'}},
      {...fy,centreId:glowNy.id,status:'participant-profiles',category:'Centre totals',title:'Centre totals (Nanyang area total)',details:{unique:'1983',attendance:'76069'}},
      {...fy,centreId:bukitBatok.id,status:'fitness',category:'Fitness',title:'Attendance entries (Bukit Batok area total)',details:{actual:'65238',unit:'entries'}},
      {...fy,centreId:bukitBatok.id,status:'fitness',category:'Fitness',title:'Unique participants (Bukit Batok area total)',details:{actual:'2696',unit:'people'}},
      {...fy,centreId:glowNy.id,status:'fitness',category:'Fitness',title:'Attendance entries (Nanyang area total)',details:{actual:'76069',unit:'entries'}},
      {...fy,centreId:glowNy.id,status:'fitness',category:'Fitness',title:'Unique participants (Nanyang area total)',details:{actual:'1983',unit:'people'}}
    ]);
    const common = {orgId:demoId,periodId:period.id,archived:false};
    await tx.insert(entries).values([
      {...common,centreId:nanyang.id,kind:'practice',title:'Welcome calls for first-time participants',category:'Outreach',status:'Good practice',date:dates.start,details:{description:'Test a short welcome call before a first visit.',outcome:'The team captured common questions to include in the welcome script.'}},
      {...common,centreId:nanyang.id,kind:'development',title:'Resident network planning meeting',category:'RN meeting',status:'Completed',date:addDays(dates.start,3),details:{description:'Discuss programme access with community partners.',outcome:'The team agreed to trial a shared signposting guide.',highlight:true}},
      {...common,centreId:bukitBatok.id,kind:'development',title:'Volunteer orientation',category:'Volunteering',status:'Planned',date:addDays(dates.end,6),details:{description:'Introduce new volunteers to the centre and its activities.',highlight:true,priority:'High'}},
      {...common,centreId:nanyang.id,kind:'development',title:'Review outreach pilot',category:'Strategic initiative',status:'In progress',date:addDays(dates.end,16),dueDate:addDays(dates.end,40),details:{description:'Review results and agree the next trial location.',progress:'30'}},
      {...common,centreId:bukitBatok.id,kind:'training',title:'Facilitation refresher',category:'Core training',status:'Scheduled',date:addDays(dates.start,8),details:{description:'Practise adapting activities to varied mobility needs.',owner:'Centre team'}},
      {...common,centreId:nanyang.id,kind:'logistics',title:'Replace activity room chairs',category:'Furniture replacement',status:'Submitted',date:dates.start,dueDate:addDays(dates.end,7),details:{description:'Replace chairs identified during a condition check.',quantity:'4',estimate:'320.00',priority:'Normal'}}
    ]);
  });
}

export async function bootstrap(db, { organisation, orgId }) {
  return db.transaction(async tx => {
    const [existing] = await tx.select().from(users).where(eq(users.subject,workspaceSubject));
    if (existing) {
      if (!existing.active || existing.role !== 'hq_admin' || (orgId && existing.orgId !== orgId)) {
        throw new Error('The shared workspace record is already configured and cannot be reassigned automatically.');
      }
      return existing;
    }

    const candidates = await tx.select().from(organisations)
      .where(orgId ? eq(organisations.id,orgId) : undefined).limit(2);
    if (candidates.length > 1) throw new Error('Set BOOTSTRAP_ORGANISATION_ID to select the existing organisation.');
    if (orgId && !candidates.length) throw new Error('The selected organisation does not exist.');
    let org = candidates[0];
    if (!org) {
      if (!organisation) throw new Error('Set BOOTSTRAP_ORGANISATION to create the first organisation.');
      [org] = await tx.insert(organisations).values({name:organisation}).returning();
    }
    await tx.insert(settings).values({orgId:org.id}).onConflictDoNothing();
    const [actor] = await tx.insert(users).values({
      orgId:org.id,subject:workspaceSubject,name:'Shared workspace',role:'hq_admin'
    }).returning();
    return actor;
  });
}
