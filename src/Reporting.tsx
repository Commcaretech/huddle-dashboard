import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Plus, Search } from 'lucide-react';
import { api, canWrite, dateLabel, monthLabel, params, type Centre, type Entry, type Period, type Report, type Workspace } from './api';
import { addDays, dateWindow, modules, priorities, singaporeToday, type Tab } from '../shared/reporting.js';
import { Badge, DeleteDialog, Empty, Failure, Field, Loading, Modal, PageControls, SaveForm, value } from './ui';
import { hasIntegratedData, IntegratedReport, useIntegratedReport } from './IntegratedReport';
import { ManualReport } from './ManualReport';

type Props = {tab:Tab; workspace:Workspace; centreId:string; area:string; period:Period; presenting:boolean; refresh:(message:string)=>void};

export function reportQuery(tab:string,centreId:string,area:string,periodId:string,archived=false,page=1,search='',filter='') {
  return {queryKey:['report',tab,centreId,area,periodId,archived,page,search,filter],
    queryFn:()=>api<Report>('/reports/'+tab+params({centreId,area,periodId,archived:String(archived),page,search,filter}))};
}
export const hasReportData=(report?:Report)=>!!(report?.rows.length||report?.conclusions.length||report?.manual.length||report?.expiries.length);

export function Reporting({tab,workspace,centreId,area,period,presenting,refresh}:Props) {
  const [page,setPage]=useState(1);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('');
  const [archived,setArchived]=useState(false);
  const [view,setView]=useState('List');
  const [edit,setEdit]=useState<Entry|null|undefined>();
  const [archive,setArchive]=useState<Entry|null>(null);
  const [conclusion,setConclusion]=useState<Entry|null|undefined>();
  const [remove,setRemove]=useState<Entry|null>(null);
  const kind = 'module' in tab ? tab.module : '';
  const integration = useIntegratedReport(tab.id,period.id,centreId,area);
  const definition = modules[kind];
  const scopedCentres=workspace.centres.filter(centre=>(!centreId || centre.id===centreId)&&(!area||centre.area===area));
  const writableCentres = scopedCentres.filter(centre=>centre.active);
  const editable = canWrite(workspace.user.role) && !!writableCentres.length && !presenting;
  const report = useQuery(reportQuery(tab.id,centreId,area,period.id,archived,page,search,filter));
  const window = report.data?.window ?? dateWindow(tab.id,period);
  const visible = report.data?.rows ?? [];
  const planning = tab.id.startsWith('next-');
  const viewOptions = tab.id === 'logistics' ? ['List','Status board'] : planning ? ['List','Timeline',tab.id==='next-two-weeks'?'Calendar':'Roadmap'] : kind==='development'?['List','Timeline']:[];
  const activeView=presenting&&kind==='development'?'Timeline':view;
  const filterOptions = definition ? [...definition.categories,...definition.statuses,...(['logistics','development'].includes(kind)?priorities:[])] : [];
  const today = singaporeToday();
  const firstDate = planning || today < period.start ? window.start : today > period.end ? period.end : today;
  const hasContent=hasReportData(report.data)||hasIntegratedData(integration.data);
  const showEmpty=presenting&&!hasContent&&!integration.pending&&!integration.error&&report.isSuccess;
  const card=(row:Entry)=><EntryCard key={row.id} row={row} centres={workspace.centres} editable={editable} edit={row.kind==='conclusion'?setConclusion:setEdit} archive={row.kind==='conclusion'?undefined:setArchive} remove={setRemove}/>;
  return <>
    <div className="page-title"><div><div className="eyebrow">{tab.group}</div><h1>{tab.name}</h1><p>{tab.description}</p></div>
      <div className="date-tile"><CalendarDays size={20}/><div><span>{tab.id.startsWith('next-')?'Planning window':'Reporting window'}</span><strong>{dateLabel(window.start)} – {dateLabel(window.end)}</strong></div></div>
    </div>
    <IntegratedReport tab={tab.id} {...integration} presenting={presenting}/>
    {showEmpty&&<p className="presentation-empty">No data yet.</p>}
    {report.isPending ? <Loading/> : report.isError ? <Failure error={report.error}/> : <>
      {!archived&&<ManualReport tab={tab.id} report={report.data} centres={scopedCentres} period={period} presenting={presenting} compare={!centreId&&!area} editable={editable} remove={setRemove} refresh={refresh}/>}
      {kind && (!presenting||visible.length>0) && <section className="panel report-panel">
        <div className="panel-heading"><div><h2>{kind==='development' ? 'Developments' : kind==='logistics' ? 'Procurement requests' : kind==='training' ? 'Training records' : 'Practices and challenges'}</h2><p>{presenting?'':tab.id==='next-two-weeks'?'Routine programme sessions appear when flagged as management highlights.':'Browse records for the selected centres and dates.'}</p></div>
          {editable && !archived && <button className="primary" onClick={()=>setEdit(null)}><Plus size={17}/> Add {definition.item}</button>}
        </div>
        {!presenting && <div className="toolbar"><label className="search"><Search size={17}/><input aria-label="Search reporting records" placeholder="Search records" maxLength={160} value={search} onChange={event=>{setSearch(event.target.value);setPage(1);}}/></label>
          <select aria-label="Filter records" value={filter} onChange={event=>{setFilter(event.target.value);setPage(1);}}><option value="">All categories and statuses</option>{filterOptions.map(option=><option key={option}>{option}</option>)}</select>
          <label className="checkbox" title="Show records staff archived. Archived records can be restored from this view."><input type="checkbox" checked={archived} onChange={event=>{setArchived(event.target.checked);setPage(1);}}/> Show archived records</label>
          {!!viewOptions.length && <select aria-label="Record view" value={view} onChange={event=>setView(event.target.value)}>{viewOptions.map(option=><option key={option}>{option}</option>)}</select>}
        </div>}
        {visible.length>0&&!archived&&['training','logistics'].includes(kind)&&<RecordSummary kind={kind} report={report.data}/>}
        {!visible.length ? <Empty title={archived?'No archived records':'No records to display'}>{search||filter?'Clear your filters to see more records.':'Records for this centre and date range will appear here.'}</Empty>
          : activeView==='Status board' ? <div className="status-board">{definition.statuses.map(status=><div key={status}><h3>{status}</h3>{visible.filter(row=>row.status===status).map(card)}</div>)}</div>
          : activeView==='Calendar' ? <div className="calendar-grid">{Array.from({length:14},(_,index)=>addDays(window.start,index)).map(day=><div key={day}><strong>{dateLabel(day)}</strong>{visible.filter(row=>row.date===day).map(card)}</div>)}</div>
          : ['Timeline','Roadmap'].includes(activeView) ? <Timeline rows={visible} planning={planning} window={window} render={card}/>
          : <div className="entry-list">{visible.map(card)}</div>}
      </section>}
      {report.data.expiries.length>0&&<section className="panel report-panel">
        <div className="panel-heading"><div><h2>Certificates expiring in the next 30 days</h2><p>Includes certificates from earlier reporting periods.</p></div></div>
        <ul>{report.data.expiries.map(row=><li key={row.id}><strong>{row.title}</strong> · {workspace.centres.find(item=>item.id===row.centreId)?.name} · {dateLabel(row.dueDate!)} {editable&&workspace.centres.some(item=>item.id===row.centreId&&item.active)&&<><button onClick={()=>setEdit(row)}>Edit</button> <button onClick={()=>setRemove(row)}>Delete</button></>}</li>)}</ul>
      </section>}
      {(!presenting||report.data.conclusions.length>0)&&<section className="panel report-panel">
        <div className="panel-heading"><div><h2>Reporting conclusion</h2><p>Record an update for information or raise an observation for discussion and action.</p></div>
        {editable && <button onClick={()=>setConclusion(null)}><Plus size={17}/> Add conclusion</button>}</div>
        {report.data.conclusions.length ? <div className="entry-list">{report.data.conclusions.map(card)}</div> : <Empty title="No conclusions for this selection"/>}
      </section>}
      <PageControls page={page} more={report.data.hasMore} onChange={setPage}/>
    </>}
    {edit!==undefined && <Modal title={edit?'Edit '+definition.item:'Add '+definition.item} close={()=>setEdit(undefined)}>
      <EntryForm row={edit} kind={kind} centres={edit?workspace.centres.filter(item=>item.active):writableCentres} periods={workspace.periods} period={period} firstDate={firstDate} onDone={()=>{setEdit(undefined);refresh('Record saved');}}/>
    </Modal>}
    {archive && <Modal title={archive.archived?'Restore record':'Archive record'} close={()=>setArchive(null)}>
      <p>{archive.title}</p><SaveForm label={archive.archived?'Restore':'Archive'} onSave={()=>api('/entries/'+archive.id,'PATCH',{archived:!archive.archived})} onDone={()=>{setArchive(null);refresh(archive.archived?'Record restored':'Record archived');}}><p className="wide">Archived records are available through the Archived filter.</p></SaveForm>
    </Modal>}
    {conclusion!==undefined && <Modal title={conclusion?'Edit reporting conclusion':'Add reporting conclusion'} close={()=>setConclusion(undefined)}>
      <ConclusionForm row={conclusion} tab={tab} centres={conclusion?workspace.centres.filter(item=>item.active):writableCentres} periods={workspace.periods} period={period} onDone={()=>{setConclusion(undefined);refresh('Conclusion saved');}}/>
    </Modal>}
    {remove&&<DeleteDialog name={remove.title} path={'/entries/'+remove.id} close={()=>setRemove(null)} onDone={()=>{setRemove(null);setPage(1);refresh('Record deleted');}}>
      {remove.kind==='conclusion'&&remove.status==='Discussion and action required'&&<p className="wide">Any linked action stays in Outstanding Actions, where staff can manage it separately.</p>}
    </DeleteDialog>}
  </>;
}

function Timeline({rows,planning,window,render}:{rows:Entry[];planning:boolean;window:Report['window'];render:(row:Entry)=>ReactNode}) {
  const dayMs=86400000;
  const length=(Date.parse(window.end)-Date.parse(window.start))/dayMs+1;
  const dateInWindow=(row:Entry)=>!planning&&typeof row.details.completedOn==='string'&&row.status==='Completed'&&row.details.completedOn>=window.start&&row.details.completedOn<=window.end?
    row.details.completedOn:row.date<window.start?window.start:row.date;
  const ordered=[...rows].sort((a,b)=>dateInWindow(a).localeCompare(dateInWindow(b)));
  const groupOf=(row:Entry)=>planning?dateInWindow(row).slice(0,7):row.status;
  const labels=planning?[...new Set(ordered.map(groupOf))]:modules.development.statuses;
  return <div className="roadmap">{labels.map(label=>{
    const group=ordered.filter(row=>groupOf(row)===label);
    return group.length>0&&<section key={label}><h3>{planning?monthLabel(label):label}</h3>
      {group.map(row=>{
        const start=dateInWindow(row);
        const end=row.dueDate&&row.dueDate>start?(row.dueDate<window.end?row.dueDate:window.end):start;
        const left=(Date.parse(start)-Date.parse(window.start))/dayMs/length*100;
        const width=((Date.parse(end)-Date.parse(start))/dayMs+1)/length*100;
        return <div className="timeline-item" key={row.id}>{render(row)}<div className="roadmap-track" role="img" aria-label={`${dateLabel(start)} to ${dateLabel(end)}`}><span style={{marginInlineStart:left+'%',width:width+'%'}}/></div></div>;
      })}</section>;
  })}</div>;
}

function RecordSummary({kind,report}:{kind:string;report:Report}) {
  const {totals}=report;
  if (kind==='training') {
    const completed=totals.find(item=>item.status==='Completed')?.count??0;
    const eligible=totals.filter(item=>['Scheduled','Ongoing','Completed'].includes(item.status)).reduce((sum,item)=>sum+item.count,0);
    return <p className="report-summary">Training record completion · {completed} / {eligible} eligible records{eligible>0?` (${Math.round(completed/eligible*100)}%)`:''}. Eligible records include scheduled, ongoing and completed training.</p>;
  }
  const money=new Intl.NumberFormat('en-SG',{style:'currency',currency:'SGD'});
  return <div className="table-wrap report-summary"><table><caption>Request totals by status</caption><thead><tr><th>Status</th><th>Requests</th><th>Estimated cost</th><th>Actual cost</th></tr></thead><tbody>
    {modules.logistics.statuses.map(status=>totals.find(item=>item.status===status)).filter(item=>item!==undefined).map(item=><tr key={item.status}><td>{item.status}</td><td>{item.count}</td><td>{item.estimate==null?'—':money.format(Number(item.estimate))}</td><td>{item.actual==null?'—':money.format(Number(item.actual))}</td></tr>)}
  </tbody></table></div>;
}

function EntryCard({row,centres,editable,edit,archive,remove}:{row:Entry;centres:Centre[];editable:boolean;edit:(row:Entry)=>void;archive?:(row:Entry)=>void;remove:(row:Entry)=>void}) {
  const today=singaporeToday();
  const overdue = row.kind==='logistics' && row.dueDate && row.dueDate<today && !['Completed','Rejected'].includes(row.status);
  const expiry = row.kind==='training' && row.category==='Certification' && row.status==='Completed' && row.dueDate && row.dueDate<=addDays(today,30)?(row.dueDate<today?'Certificate expired':'Expires within 30 days'):null;
  const labels:Record<string,string> = {summary:'Summary',observation:'Key observation',evidence:'Supporting evidence',implications:'Implications',recommendation:'Recommended action',owner:'Responsible person',dueDate:'Due date',priority:'Priority'};
  for (const field of modules[row.kind]?.fields ?? []) labels[field.key]=field.label;
  return <article className="entry-card"><div className="entry-heading"><div>
    <div className="entry-meta">{centres.find(centre=>centre.id===row.centreId)?.name} · {dateLabel(row.date)}{row.kind!=='conclusion' && ' · '+row.category}</div><h3>{row.title}</h3></div>
    <div className="entry-status">{overdue && <Badge tone="red">Overdue</Badge>}{expiry&&<Badge tone={expiry==='Certificate expired'?'red':'amber'}>{expiry}</Badge>}{row.kind!=='conclusion' && <Badge tone={['Good practice','Completed','Approved'].includes(row.status)?'green':'neutral'}>{row.status}</Badge>}</div></div>
    {row.dueDate && row.kind!=='conclusion' && <p className={overdue?'overdue-date':'muted'}>{row.kind==='logistics'?'Needed by ':row.kind==='training'&&row.category==='Certification'?'Certificate expires ':'Due '}{dateLabel(row.dueDate)}</p>}
    {row.details.description && <p>{row.details.description}</p>}
    <dl className="details">{Object.entries(row.details).filter(([key,item])=>key!=='description' && Boolean(item)).map(([key,item])=>
      <div key={key}><dt>{key==='highlight'?'Management highlight':labels[key]??key}</dt><dd>{key==='document'?<a href={String(item)} target="_blank" rel="noreferrer">Open document</a>:typeof item==='boolean'?'Yes':key==='dueDate'||modules[row.kind]?.fields.some(field=>field.key===key&&field.type==='date')?dateLabel(String(item)):String(item)}</dd></div>)}</dl>
    {editable && centres.some(centre=>centre.id===row.centreId&&centre.active) && <div className="entry-buttons">{!row.archived && <button onClick={()=>edit(row)}>Edit</button>}{archive&&<button onClick={()=>archive(row)}>{row.archived?'Restore':'Archive'}</button>}<button onClick={()=>remove(row)}>Delete</button></div>}
  </article>;
}

function EntryForm({row,kind,centres,periods,period,firstDate,onDone}:{row:Entry|null;kind:string;centres:Centre[];periods:Period[];period:Period;firstDate:string;onDone:()=>void}) {
  const definition=modules[kind];
  return <SaveForm onDone={onDone} onSave={data=>{
    const details:Record<string,string|boolean>=Object.fromEntries(definition.fields.map(field=>[field.key,value(data,field.key)]));
    if (kind==='development') details.highlight=data.has('highlight');
    if (kind==='development'||kind==='logistics') details.priority=value(data,'priority');
    return api(row?'/entries/'+row.id:'/entries',row?'PATCH':'POST',{
      centreId:value(data,'centreId'),periodId:row?value(data,'periodId'):period.id,kind,
      title:value(data,'title'),category:value(data,'category'),status:value(data,'status'),date:value(data,'date'),dueDate:value(data,'dueDate')||null,details
    });
  }}>
    <Field label="Title" wide><input name="title" required maxLength={160} defaultValue={row?.title}/></Field>
    <Field label="Centre"><select name="centreId" required defaultValue={row?.centreId??(centres.length===1?centres[0].id:'')}><option value="" disabled>Select a centre</option>{centres.map(centre=><option key={centre.id} value={centre.id}>{centre.name}</option>)}</select></Field>
    {row&&<Field label="Reporting period"><select name="periodId" defaultValue={row.periodId}>{periods.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>}
    <Field label="Category"><select name="category" defaultValue={row?.category}>{definition.categories.map(category=><option key={category}>{category}</option>)}</select></Field>
    <Field label="Status"><select name="status" defaultValue={row?.status}>{definition.statuses.map(status=><option key={status}>{status}</option>)}</select></Field>
    <Field label={definition.date}><input name="date" type="date" required defaultValue={row?.date??firstDate}/></Field>
    <Field label={definition.due}><input name="dueDate" type="date" defaultValue={row?.dueDate??''}/></Field>
    {(kind==='development'||kind==='logistics') && <Field label="Priority"><select name="priority" defaultValue={String(row?.details.priority??'Normal')}>{priorities.map(priority=><option key={priority}>{priority}</option>)}</select></Field>}
    {definition.fields.map(field=><Field key={field.key} label={field.label} wide={!field.type&&field.key!=='owner'}>
      {field.type || field.key==='owner' ? <input name={field.key} required={field.required} type={field.type==='url'?'url':field.type==='date'?'date':'text'} inputMode={field.type==='money'?'decimal':field.type==='percent'||field.type==='quantity'?'numeric':undefined} defaultValue={String(row?.details[field.key]??'')}/>
        : <textarea name={field.key} required={field.required} maxLength={4000} defaultValue={String(row?.details[field.key]??'')}/>}
    </Field>)}
    {kind==='development' && <label className="checkbox wide"><input name="highlight" type="checkbox" defaultChecked={row?.details.highlight===true}/> Management highlight</label>}
  </SaveForm>;
}

function ConclusionForm({row,tab,centres,periods,period,onDone}:{row:Entry|null;tab:Tab;centres:Centre[];periods:Period[];period:Period;onDone:()=>void}) {
  const [type,setType]=useState(row?.status??'For information only');
  return <SaveForm onDone={onDone} onSave={data=>{
    const fields = type==='For information only'?['summary']:['observation','evidence','implications','recommendation','owner','dueDate','priority'];
    return api('/conclusions'+(row?'/'+row.id:''),row?'PATCH':'POST',{centreId:value(data,'centreId'),periodId:row?value(data,'periodId'):period.id,tab:tab.id,type,...Object.fromEntries(fields.map(field=>[field,value(data,field)]))});
  }}>
    <Field label="Centre"><select name="centreId" required defaultValue={row?.centreId??(centres.length===1?centres[0].id:'')}><option value="" disabled>Select a centre</option>{centres.map(centre=><option key={centre.id} value={centre.id}>{centre.name}</option>)}</select></Field>
    {row&&<Field label="Reporting period"><select name="periodId" defaultValue={row.periodId}>{periods.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>}
    <Field label="Reporting type"><select value={type} onChange={event=>setType(event.target.value)}><option>For information only</option><option>Discussion and action required</option></select></Field>
    {row?.status==='Discussion and action required'&&type==='For information only'&&<p className="wide">The linked action stays in Outstanding Actions.</p>}
    {type==='For information only'?<Field label="Summary" wide><textarea key="summary" name="summary" required maxLength={4000} defaultValue={String(row?.details.summary??'')}/></Field>:<>
      {Object.entries({observation:'Key observation',evidence:'Supporting evidence',implications:'Implications',recommendation:'Recommended action'}).map(([key,label])=><Field key={key} label={label} wide><textarea name={key} required maxLength={4000} defaultValue={String(row?.details[key]??'')}/></Field>)}
      <Field label="Responsible person"><input name="owner" required maxLength={160} defaultValue={String(row?.details.owner??'')}/></Field>
      <Field label="Due date"><input name="dueDate" type="date" required defaultValue={row?.dueDate??''}/></Field>
      <Field label="Priority"><select name="priority" defaultValue={String(row?.details.priority??'Normal')}>{priorities.map(priority=><option key={priority}>{priority}</option>)}</select></Field>
    </>}
  </SaveForm>;
}
