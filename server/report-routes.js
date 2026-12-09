import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { actions, actionHistory, audit, centres, entries, periods } from './db/schema.js';
import { canManage, canWrite, centreScope } from './permissions.js';
import { actionCreate, actionUpdate, conclusionInput, entryInput, manualInput, selection, uid } from './validation-hub.js';
import { actionStatuses, addDays, dateWindow, priorities, singaporeToday, tabs } from '../shared/reporting.js';
import { manualReports } from '../shared/manual-reporting.js';

export class RequestError extends Error {
  constructor(status,message) { super(message); this.status = status; }
}
export function requireAccess(allowed) {
  if (!allowed) throw new RequestError(403,'You do not have permission for this operation.');
}
export const log = (tx,actor,event,recordId) => tx.insert(audit).values({orgId:actor.orgId,actorId:actor.id,event,recordId});

async function requirePeriod(db, actor, periodId, lock = false) {
  const query = db.select().from(periods).where(and(eq(periods.orgId,actor.orgId),eq(periods.id,periodId),isNull(periods.deletedAt)));
  const [period] = await (lock?query.for('share'):query);
  if (!period) throw new RequestError(404,'Reporting period was not found.');
  return period;
}
function requireActiveCentre(actor, centreId) {
  requireAccess(actor.centres.some(centre => centre.id === centreId && centre.active));
}
async function lockCentre(tx,actor,id) {
  requireActiveCentre(actor,id);
  const [centre] = await tx.select({id:centres.id}).from(centres)
    .where(and(eq(centres.orgId,actor.orgId),eq(centres.id,id),eq(centres.active,true),isNull(centres.deletedAt))).for('share');
  requireAccess(!!centre);
}
function liveScope(actor,table,centreId,area) {
  return and(centreScope(actor,table,centreId,area),isNull(table.deletedAt));
}
function parseEntry(body) {
  if (body?.kind !== 'manual') return entryInput.parse(body);
  const {tab,...input} = manualInput.parse(body);
  return {...input,status:tab};
}
async function unlinkAction(tx,actor,conclusionId) {
  const [linked] = await tx.update(actions).set({conclusionId:null,updatedAt:new Date()})
    .where(eq(actions.conclusionId,conclusionId)).returning({id:actions.id});
  if (linked) await tx.insert(actionHistory).values({actionId:linked.id,actorId:actor.id,changes:{event:'Unlinked from conclusion',conclusionId}});
}
async function saveConclusion(tx,actor,input,period,existing) {
  const {centreId,periodId,tab,type,...details} = input;
  const common = {orgId:actor.orgId,centreId,periodId};
  const values = {...common,kind:'conclusion',category:tab,status:type,title:type,date:period.end,dueDate:details.dueDate??null,details};
  const [row] = existing
    ? await tx.update(entries).set({...values,updatedAt:new Date()}).where(eq(entries.id,existing.id)).returning()
    : await tx.insert(entries).values(values).returning();
  if (type === 'Discussion and action required') {
    const changes = {tab,description:details.recommendation,owner:details.owner,dueDate:details.dueDate,priority:details.priority};
    const [linked] = await tx.select().from(actions).where(eq(actions.conclusionId,row.id)).for('update');
    if (linked && !linked.deletedAt) {
      const previous = {...existing.details,description:existing.details.recommendation,tab:existing.category,centreId:existing.centreId,periodId:existing.periodId};
      const corrections = Object.fromEntries(Object.entries({...changes,centreId,periodId}).filter(([key,value])=>value!==previous[key]));
      if (Object.keys(corrections).length) {
        await tx.update(actions).set({...corrections,updatedAt:new Date()}).where(eq(actions.id,linked.id));
        await tx.insert(actionHistory).values({actionId:linked.id,actorId:actor.id,changes:{...corrections,event:'Updated from conclusion'}});
      }
    } else if (!linked) {
      const [action] = await tx.insert(actions).values({...common,...changes,conclusionId:row.id}).returning();
      await tx.insert(actionHistory).values({actionId:action.id,actorId:actor.id,changes:{status:'Pending',event:'Created from conclusion'}});
    }
  } else if (existing?.status === 'Discussion and action required') {
    await unlinkAction(tx,actor,row.id);
  }
  await log(tx,actor,existing?'conclusion.updated':'conclusion.created',row.id);
  return row;
}
const resultLimit = 100;
const isArchived = z.enum(['true','false']).default('false').transform(value => value === 'true');
const pageQuery = selection.extend({ page:z.coerce.number().int().min(1).max(10000).default(1) });

export function reportRoutes(db) {
  const router = Router();
  router.get('/reports/:tab', async (req,res) => {
    const tab = tabs.find(item => item.id === req.params.tab);
    if (!tab) throw new RequestError(404,'Reporting tab was not found.');
    const {centreId,area,periodId,archived,page,search,filter} = pageQuery.extend({
      archived:isArchived, search:z.string().trim().max(160).optional(), filter:z.string().trim().max(160).optional()
    }).parse(req.query);
    if (!periodId) throw new RequestError(400,'Select a reporting period.');
    const period = await requirePeriod(db,req.actor,periodId);
    const window = dateWindow(tab.id,period);
    const scope = liveScope(req.actor,entries,centreId,area);
    const tabScope = and(scope,eq(entries.archived,archived),inArray(entries.periodId,
      db.select({id:periods.id}).from(periods).where(and(eq(periods.orgId,req.actor.orgId),isNull(periods.deletedAt)))));
    const kind = 'module' in tab ? tab.module : null;
    const mode = tab.id === 'recent-developments' ? 'recent' : tab.id === 'next-two-weeks' ? 'upcoming' : 'roadmap';
    let dateFilter = eq(entries.periodId,period.id);
    if (kind === 'development') {
      dateFilter = and(lte(entries.date,window.end), mode === 'roadmap'
        ? or(gte(entries.date,window.start),gte(entries.dueDate,window.start))
        : gte(entries.date,window.start));
    }
    if (kind === 'development' && mode === 'recent') {
      const outcomeDate = sql`${entries.details}->>'completedOn'`;
      dateFilter = or(dateFilter,and(eq(entries.status,'Completed'),gte(outcomeDate,window.start),lte(outcomeDate,window.end)));
    }
    const highlightFilter = mode === 'upcoming'
      ? or(ne(entries.category,'Programme'),sql`${entries.details}->>'highlight' = 'true'`)
      : undefined;
    const categoryFilter = filter
      ? or(eq(entries.category,filter),eq(entries.status,filter),sql`${entries.details}->>'priority' = ${filter}`)
      : undefined;
    const searchFilter = search ? sql`strpos(lower(concat_ws(' ',${entries.title},${entries.category},${entries.status},${entries.details}::text)),lower(${search})) > 0` : undefined;
    const manualScope = and(scope,eq(entries.archived,false),eq(entries.kind,'manual'),eq(entries.status,tab.id));
    const historicalPeriods = tab.id === 'kpi-performance' ? await db.select().from(periods).where(and(
      eq(periods.orgId,req.actor.orgId),isNull(periods.deletedAt),eq(periods.kind,period.kind),lt(periods.end,period.start)
    )).orderBy(desc(periods.end),periods.id).limit(5) : [];
    const filteredRows = and(tabScope,kind?eq(entries.kind,kind):undefined,dateFilter,highlightFilter,categoryFilter,searchFilter);
    const sumCost = key => sql`sum(case when (${entries.details}->>${key}) ~ '^[0-9]{1,12}([.][0-9]{1,2})?$' then (${entries.details}->>${key})::numeric end)`;
    const today=singaporeToday();
    const [rows, conclusions, manual, history, totals, expiries] = await Promise.all([
      kind ? db.select().from(entries)
        .where(filteredRows)
        .orderBy(mode === 'recent' ? desc(entries.date) : asc(entries.date),entries.id)
        .limit(resultLimit + 1).offset((page - 1) * resultLimit) : [],
      db.select().from(entries)
        .where(and(scope,eq(entries.archived,false),eq(entries.kind,'conclusion'),eq(entries.category,tab.id),eq(entries.periodId,period.id)))
        .orderBy(desc(entries.createdAt),entries.id).limit(resultLimit + 1).offset((page - 1) * resultLimit),
      manualReports[tab.id] && !archived ? db.select().from(entries).where(and(manualScope,eq(entries.periodId,period.id)))
        .orderBy(entries.category,entries.title,desc(entries.date),entries.id).limit(resultLimit+1).offset((page-1)*resultLimit) : [],
      historicalPeriods.length ? db.select().from(entries).where(and(manualScope,inArray(entries.periodId,historicalPeriods.map(item=>item.id)))) : [],
      (kind==='training'||kind==='logistics') && !archived ? db.select({status:entries.status,count:sql`count(*)::int`,
        ...(kind==='logistics'?{estimate:sumCost('estimate'),actual:sumCost('actual')}:{})})
        .from(entries).where(filteredRows).groupBy(entries.status) : [],
      kind==='training'&&!archived ? db.select().from(entries).where(and(tabScope,eq(entries.kind,'training'),eq(entries.category,'Certification'),
        eq(entries.status,'Completed'),gte(entries.dueDate,today),lte(entries.dueDate,addDays(today,30))))
        .orderBy(entries.dueDate,entries.id).limit(resultLimit) : []
    ]);
    res.json({window, rows:rows.slice(0,resultLimit), conclusions:conclusions.slice(0,resultLimit),
      manual:manual.slice(0,resultLimit), history, historicalPeriods, totals, expiries,
      hasMore:rows.length > resultLimit || conclusions.length > resultLimit || manual.length > resultLimit});
  });

  router.post('/entries', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const input = parseEntry(req.body);
    const created = await db.transaction(async tx => {
      await lockCentre(tx,actor,input.centreId);
      await requirePeriod(tx,actor,input.periodId,true);
      const [row] = await tx.insert(entries).values({...input,orgId:actor.orgId}).returning();
      await log(tx,actor,'entry.created',row.id);
      return row;
    });
    res.status(201).json(created);
  });

  router.patch('/entries/:id', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const id = uid.parse(req.params.id);
    const archive = req.body?.archived !== undefined;
    const input = archive ? z.object({archived:z.boolean()}).strict().parse(req.body) : parseEntry(req.body);
    const updated = await db.transaction(async tx => {
      const [row] = await tx.select().from(entries).where(and(liveScope(actor,entries),eq(entries.id,id))).for('update');
      if (!row || row.kind === 'conclusion') throw new RequestError(404,'Record was not found.');
      await lockCentre(tx,actor,row.centreId);
      if (!archive) {
        if (row.archived || input.kind !== row.kind || (row.kind==='manual' && input.status!==row.status)) {
          throw new RequestError(409,'Restore archived records before editing. The reporting page and record type are fixed.');
        }
        if (input.centreId!==row.centreId) await lockCentre(tx,actor,input.centreId);
        await requirePeriod(tx,actor,input.periodId,true);
      }
      const [saved] = await tx.update(entries).set({...input,updatedAt:new Date()}).where(eq(entries.id,id)).returning();
      await log(tx,actor,archive ? input.archived ? 'entry.archived' : 'entry.restored' : 'entry.updated',id);
      return saved;
    });
    res.json(updated);
  });

  router.delete('/entries/:id', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const id = uid.parse(req.params.id);
    await db.transaction(async tx => {
      const [row] = await tx.select().from(entries).where(and(liveScope(actor,entries),eq(entries.id,id))).for('update');
      if (!row) throw new RequestError(404,'Record was not found.');
      await lockCentre(tx,actor,row.centreId);
      await tx.update(entries).set({deletedAt:new Date()}).where(eq(entries.id,id));
      if (row.kind === 'conclusion') await unlinkAction(tx,actor,id);
      await log(tx,actor,row.kind==='conclusion'?'conclusion.deleted':'entry.deleted',id);
    });
    res.json({deleted:true});
  });

  router.post('/conclusions', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const input = conclusionInput.parse(req.body);
    const saved = await db.transaction(async tx => {
      await lockCentre(tx,actor,input.centreId);
      return saveConclusion(tx,actor,input,await requirePeriod(tx,actor,input.periodId,true));
    });
    res.status(201).json(saved);
  });
  router.patch('/conclusions/:id', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const id = uid.parse(req.params.id);
    const input = conclusionInput.parse(req.body);
    const saved = await db.transaction(async tx => {
      const [row] = await tx.select().from(entries).where(and(liveScope(actor,entries),eq(entries.id,id),eq(entries.kind,'conclusion'))).for('update');
      if (!row) throw new RequestError(404,'Conclusion was not found.');
      if (row.category!==input.tab) throw new RequestError(409,'The conclusion belongs to its original reporting page.');
      await lockCentre(tx,actor,row.centreId);
      if (input.centreId!==row.centreId) await lockCentre(tx,actor,input.centreId);
      return saveConclusion(tx,actor,input,await requirePeriod(tx,actor,input.periodId,true),row);
    });
    res.json(saved);
  });

  router.get('/actions', async (req,res) => {
    const {centreId,area,periodId,page,status,owner,priority,tab,due} = pageQuery.extend({
      status:z.enum(['Open actions','All actions',...actionStatuses]).default('Open actions'),
      owner:z.string().trim().max(160).optional(), priority:z.enum(priorities).optional(),
      tab:z.enum(tabs.map(item => item.id)).optional(), due:z.iso.date().optional()
    }).parse(req.query);
    const period = periodId && await requirePeriod(db,req.actor,periodId);
    const scope = liveScope(req.actor,actions,centreId,area);
    const rows = await db.select({action:actions,periodName:periods.name,periodStart:periods.start}).from(actions)
      .innerJoin(periods,and(eq(periods.id,actions.periodId),eq(periods.orgId,actions.orgId)))
      .where(and(scope,isNull(periods.deletedAt),
        period ? or(eq(actions.periodId,period.id),and(lte(periods.start,period.end),ne(actions.status,'Completed'))) : undefined,
        status === 'Open actions' ? ne(actions.status,'Completed') : status === 'All actions' ? undefined : eq(actions.status,status),
        owner ? sql`strpos(lower(${actions.owner}), lower(${owner})) > 0` : undefined,
        priority ? eq(actions.priority,priority) : undefined, tab ? eq(actions.tab,tab) : undefined,
        due ? lte(actions.dueDate,due) : undefined))
      .orderBy(asc(actions.dueDate),actions.id).limit(resultLimit + 1).offset((page-1)*resultLimit);
    const today = singaporeToday();
    res.json({rows:rows.slice(0,resultLimit).map(({action,periodName,periodStart}) => ({
      ...action,periodName,overdue:action.dueDate < today && action.status !== 'Completed',
      carriedForward:!!period && periodStart < period.start && action.status !== 'Completed'
    })),hasMore:rows.length > resultLimit});
  });

  router.post('/actions', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const input = actionCreate.parse(req.body);
    const saved = await db.transaction(async tx => {
      await lockCentre(tx,actor,input.centreId);
      await requirePeriod(tx,actor,input.periodId,true);
      const [row] = await tx.insert(actions).values({...input,orgId:actor.orgId}).returning();
      await tx.insert(actionHistory).values({actionId:row.id,actorId:actor.id,changes:{status:'Pending',event:'Created directly'}});
      await log(tx,actor,'action.created',row.id);
      return row;
    });
    res.status(201).json(saved);
  });

  router.delete('/actions/:id', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const id = uid.parse(req.params.id);
    await db.transaction(async tx => {
      const [row] = await tx.select().from(actions).where(and(liveScope(actor,actions),eq(actions.id,id))).for('update');
      if (!row) throw new RequestError(404,'Action was not found.');
      await lockCentre(tx,actor,row.centreId);
      await tx.update(actions).set({deletedAt:new Date()}).where(eq(actions.id,id));
      await log(tx,actor,'action.deleted',id);
    });
    res.json({deleted:true});
  });

  router.get('/actions/:id/history', async (req,res) => {
    const id = uid.parse(req.params.id);
    const [action] = await db.select({id:actions.id}).from(actions).where(and(liveScope(req.actor,actions),eq(actions.id,id)));
    if (!action) throw new RequestError(404,'Action was not found.');
    const history = await db.select().from(actionHistory).where(eq(actionHistory.actionId,id)).orderBy(desc(actionHistory.createdAt)).limit(resultLimit);
    res.json(history);
  });

  router.patch('/actions/:id', async (req,res) => {
    const actor = req.actor;
    requireAccess(canWrite(actor.role));
    const id = uid.parse(req.params.id);
    const {details,...input} = actionUpdate.parse(req.body);
    const saved = await db.transaction(async tx => {
      const [action] = await tx.select().from(actions).where(and(liveScope(actor,actions),eq(actions.id,id))).for('update');
      if (!action) throw new RequestError(404,'Action was not found.');
      await lockCentre(tx,actor,action.centreId);
      if (action.status === 'Completed' && input.status !== 'Completed') requireAccess(canManage(actor.role));
      const completedAt = input.status === 'Completed' ? action.completedAt ?? new Date() : null;
      const [row] = await tx.update(actions).set({...input,...details,completedAt,updatedAt:new Date()}).where(eq(actions.id,id)).returning();
      await tx.insert(actionHistory).values({actionId:id,actorId:actor.id,changes:{from:action.status,...input,...details}});
      await log(tx,actor,'action.updated',id);
      return row;
    });
    res.json(saved);
  });
  return router;
}
