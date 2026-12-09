import { z } from 'zod';
import { addDays, areas, modules, tabs, periodKinds, priorities, actionStatuses } from '../shared/reporting.js';
import { manualReports } from '../shared/manual-reporting.js';

export const uid = z.uuid();
export const short = z.string().trim().min(1).max(160);
const bodyText = z.string().trim().max(4000);
export const https = z.string().trim().max(2048).url().refine(value => new URL(value).protocol === 'https:', 'Enter an HTTPS URL.');
export const selection = z.object({ centreId:uid.optional(), area:z.enum(areas).optional(), periodId:uid.optional() });
export const centreInput = z.object({ name:short, code:z.string().trim().regex(/^[A-Z0-9_-]{2,32}$/), active:z.boolean().default(true), area:z.enum(areas).optional() }).strict();
export const periodInput = z.object({ name:short.transform(name=>name.replace(/^week\s+(\d+)$/i,'Week $1')), kind:z.enum(periodKinds), start:z.iso.date(), end:z.iso.date() }).strict()
  .refine(p => p.end >= p.start, {path:['end'],message:'End date must be on or after the start date.'})
  .refine(p => p.kind !== 'Fortnightly' || !z.iso.date().safeParse(p.start).success || p.end === addDays(p.start,13),
    {path:['end'],message:'A fortnight is 14 days. Choose Custom for other date ranges.'});
export const settingsInput = z.object({ name:short, logoUrl:https.nullable(), fiscalStartMonth:z.number().int().min(1).max(12), fortnightAnchor:z.iso.date() }).strict();
export const entryInput = z.object({
  centreId:uid, periodId:uid, kind:z.enum(['practice','development','training','logistics']),
  title:short, category:short, status:short, date:z.iso.date(), dueDate:z.iso.date().nullable(),
  details:z.record(z.string(),z.union([bodyText,z.boolean()]))
}).strict().superRefine((row,ctx) => {
  const definition = modules[row.kind];
  function issue(field, message) { ctx.addIssue({code:'custom',path:[field],message}); }
  if (!definition.categories.includes(row.category)) issue('category','Choose a supported category.');
  if (!definition.statuses.includes(row.status)) issue('status','Choose a supported status.');
  if (row.dueDate && row.dueDate < row.date) issue('dueDate','Due date must be on or after the event date.');
  const rules = {money:/^\d{1,12}(\.\d{1,2})?$/,quantity:/^[1-9]\d{0,6}$/,percent:/^(100|[1-9]?\d)$/};
  for (const field of definition.fields) {
    const value = row.details[field.key] ?? '';
    if (typeof value !== 'string' || (field.required && !value)) issue(field.key, field.label + ' is required.');
    else if (value && field.type === 'url' && !https.safeParse(value).success) issue(field.key, 'Enter an HTTPS link.');
    else if (value && field.type === 'date' && !z.iso.date().safeParse(value).success) issue(field.key, 'Enter a valid date.');
    else if (value && rules[field.type] && !rules[field.type].test(value)) issue(field.key, 'Enter a valid ' + field.label.toLowerCase() + '.');
  }
  const allowed = new Set(definition.fields.map(field => field.key));
  if (row.kind === 'development') allowed.add('highlight');
  if (row.kind === 'development' || row.kind === 'logistics') allowed.add('priority');
  for (const key of Object.keys(row.details)) if (!allowed.has(key)) issue(key,'Unsupported field.');
  if (row.details.highlight !== undefined && typeof row.details.highlight !== 'boolean') issue('highlight','Use a checkbox.');
  if (row.details.priority !== undefined && !z.enum(priorities).safeParse(row.details.priority).success) issue('priority','Select a priority.');
});
const conclusionBase = z.object({ centreId:uid, periodId:uid, tab:z.enum(tabs.map(tab => tab.id)) });
export const manualInput = z.object({centreId:uid,periodId:uid,kind:z.literal('manual'),tab:z.enum(Object.keys(manualReports)),
  title:short, category:short, date:z.iso.date(), dueDate:z.iso.date().nullable(), details:z.record(z.string(),z.string().trim().max(160))
}).strict().superRefine((row,ctx)=>{
  const issue = (field,message) => ctx.addIssue({code:'custom',path:[field],message});
  const group = manualReports[row.tab]?.find(item=>item.category===row.category);
  if (!group) return issue('category','Choose a supported reporting measure.');
  if (!Object.values(row.details).some(Boolean)) issue('details','Enter at least one value.');
  for (const key of Object.keys(row.details)) if (!group.fields.some(field=>field.key===key)) issue(key,'Unsupported field.');
  for (const field of group.fields) {
    const value = row.details[field.key];
    if (!value && field.required) issue(field.key,`${field.label} is required.`);
    if (!value) continue;
    if (field.type==='count' && !/^\d{1,9}$/.test(value)) issue(field.key,'Enter a whole number of zero or more.');
    if (field.type==='decimal' && !/^-?\d{1,9}(\.\d{1,4})?$/.test(value)) issue(field.key,'Enter a valid number with up to four decimal places.');
  }
  if (row.category==='Leave' && (!row.dueDate || row.dueDate < row.date)) issue('dueDate','Enter a leave end date on or after the start.');
  if (row.category!=='Leave' && row.dueDate) issue('dueDate','End date applies to leave entries only.');
  if (row.category==='KPI' && !row.details.actual && !row.details.target) issue('actual','Enter an actual value or a target.');
  if (row.category==='Training coverage' && Number(row.details.trained)>Number(row.details.headcount)) issue('trained','Staff trained cannot exceed the eligible headcount.');
  if (row.category==='SPPB' || row.category==='MMSE') {
    const max = row.category==='SPPB'?12:30;
    for (const key of ['average','amber','green']) if (row.details[key] && (Number(row.details[key])<0 || Number(row.details[key])>max)) issue(key,`Enter a score from 0 to ${max}.`);
    if (row.details.unit!=='points') issue('unit','Use points for this assessment.');
  }
  const {amber,green,direction,protocol}=row.details;
  if (amber || green || direction) {
    if (!amber || !green || !protocol || !['Higher is better','Lower is better'].includes(direction)) issue('details','Enter both thresholds, a direction and an approved protocol.');
    else if (direction==='Higher is better' ? Number(amber)>=Number(green) : Number(amber)<=Number(green)) issue('green','Green must be further in the selected direction than amber.');
  }
});
export const actionDetails = z.object({tab:z.enum(tabs.map(tab => tab.id)),description:bodyText.min(1),owner:short,dueDate:z.iso.date(),priority:z.enum(priorities)}).strict();
export const actionCreate = actionDetails.extend({centreId:uid,periodId:uid});
export const conclusionInput = z.discriminatedUnion('type', [
  conclusionBase.extend({ type:z.literal('For information only'), summary:bodyText.min(1) }).strict(),
  conclusionBase.extend({
    type:z.literal('Discussion and action required'), observation:bodyText.min(1), evidence:bodyText.min(1), implications:bodyText.min(1),
    recommendation:bodyText.min(1), owner:short, dueDate:z.iso.date(), priority:z.enum(priorities)
  }).strict()
]);
export const actionUpdate = z.object({ status:z.enum(actionStatuses), progress:z.number().int().min(0).max(100), evidence:bodyText, details:actionDetails.optional() }).strict()
  .refine(row => row.status === 'Completed' ? row.progress === 100 && !!row.evidence : row.progress < 100, {
    path:['progress'], message:'Completion requires 100% progress and evidence. Open actions must be below 100%.'
  });
