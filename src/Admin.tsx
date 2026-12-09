import { useState } from 'react';
import { Building2, CalendarDays, Database, Settings2 } from 'lucide-react';
import { addDays, areas, currentPeriod, fortnight, periodKinds, singaporeToday } from '../shared/reporting.js';
import { api, dateLabel, type Centre, type Period, type Workspace } from './api';
import { Badge, DeleteDialog, Empty, Field, Modal, SaveForm, value } from './ui';
import { IntegrationSources } from './IntegrationSources';

const views=[['Centres',Building2],['Periods',CalendarDays],['Organisation',Settings2],['Data sources',Database]] as const;
type View = typeof views[number][0];
export function Admin({workspace,initial,refresh}:{workspace:Workspace;initial:View;refresh:(message:string)=>void}) {
  const [view,setView]=useState<View>(initial);
  return <>
    <div className="page-title"><div><div className="eyebrow">Administration</div><h1>{view}</h1><p>Manage the reporting workspace for {workspace.organisation}.</p></div></div>
    <div className="settings-nav">{views.map(([name,Icon])=><button key={name} aria-pressed={name===view} onClick={()=>setView(name)}><Icon size={17}/>{name}</button>)}</div>
    <section className="panel report-panel">
      {view==='Centres'&&<Centres workspace={workspace} refresh={refresh}/>}
      {view==='Periods'&&<Periods workspace={workspace} refresh={refresh}/>}
      {view==='Organisation'&&<Organisation workspace={workspace} refresh={refresh}/>}
      {view==='Data sources'&&<IntegrationSources workspace={workspace}/>}
    </section>
  </>;
}
type SettingsProps = {workspace:Workspace;refresh:(message:string)=>void};
function Centres({workspace,refresh}:SettingsProps) {
  const [edit,setEdit]=useState<Centre|null|undefined>();
  const [remove,setRemove]=useState<Centre|null>(null);
  return <>
    <div className="panel-heading"><div><h2>Centre registry</h2><p>Inactive centres remain available for historical reporting.</p></div><button className="primary" onClick={()=>setEdit(null)}>Add centre</button></div>
    {workspace.centres.length?<div className="table-wrap"><table><thead><tr><th>Centre</th><th>Code</th><th>Area</th><th>Status</th><th>Manage</th></tr></thead><tbody>
      {workspace.centres.map(centre=><tr key={centre.id}><td>{centre.name}</td><td>{centre.code}</td><td>{centre.area}</td><td><Badge tone={centre.active?'green':'neutral'}>{centre.active?'Active':'Inactive'}</Badge></td><td><div className="entry-buttons"><button onClick={()=>setEdit(centre)}>Edit</button><button onClick={()=>setRemove(centre)}>Delete</button></div></td></tr>)}</tbody></table></div>:<Empty title="No centres configured"/>}
    {edit!==undefined&&<Modal title={edit?'Edit centre':'Add centre'} close={()=>setEdit(undefined)}>
      <SaveForm onDone={()=>{setEdit(undefined);refresh('Centre saved');}} onSave={data=>api(edit?'/admin/centres/'+edit.id:'/admin/centres',edit?'PATCH':'POST',{name:value(data,'name'),code:value(data,'code'),active:data.has('active'),area:value(data,'area')})}>
        <Field label="Centre name"><input name="name" required maxLength={160} defaultValue={edit?.name}/></Field>
        <Field label="Centre code"><input name="code" required pattern="[A-Z0-9_\\-]{2,32}" defaultValue={edit?.code}/></Field>
        <Field label="Area"><select name="area" defaultValue={edit?.area??'Other'}>{areas.map(area=><option key={area}>{area}</option>)}</select></Field>
        <label className="checkbox wide"><input name="active" type="checkbox" defaultChecked={edit?.active??true}/> Active</label>
      </SaveForm>
    </Modal>}
    {remove&&<DeleteDialog name={remove.name} path={'/admin/centres/'+remove.id} close={()=>setRemove(null)} onDone={()=>{setRemove(null);refresh('Centre deleted');}}><p className="wide">This centre and its records will disappear from reporting. Saved records will be retained.</p></DeleteDialog>}
  </>;
}
function Periods({workspace,refresh}:SettingsProps) {
  const [edit,setEdit]=useState<Period|null|undefined>();
  const [remove,setRemove]=useState<Period|null>(null);
  const [offset,setOffset]=useState(0);
  const anchor=workspace.settings.fortnightAnchor;
  const suggestion=fortnight(addDays(singaporeToday(),offset*14),anchor);
  const current=currentPeriod(workspace.periods,singaporeToday());
  return <>
    <div className="panel-heading"><div><h2>Reporting periods</h2><p>Dates use Asia/Singapore. The fortnight anchor is {dateLabel(anchor)}.</p></div><button className="primary" onClick={()=>{setOffset(0);setEdit(null);}}>Add period</button></div>
    {workspace.periods.length?<div className="table-wrap"><table><thead><tr><th>Reporting period</th><th>Type</th><th>Start</th><th>End</th><th>Manage</th></tr></thead><tbody>
      {workspace.periods.map(period=><tr key={period.id}><td>{period.name} {current?.id===period.id&&<Badge tone="green">Current</Badge>}</td><td>{period.kind}</td><td>{dateLabel(period.start)}</td><td>{dateLabel(period.end)}</td><td><div className="entry-buttons"><button onClick={()=>setEdit(period)}>Edit</button><button onClick={()=>setRemove(period)}>Delete</button></div></td></tr>)}</tbody></table></div>:<Empty title="No periods configured"/>}
    {edit!==undefined&&<Modal title={edit?'Edit reporting period':'Add reporting period'} close={()=>setEdit(undefined)}>
      {!edit&&<div className="toolbar period-tools"><button onClick={()=>setOffset(offset-1)}>Earlier fortnight</button><button onClick={()=>setOffset(offset+1)}>Later fortnight</button></div>}
      <SaveForm onDone={()=>{setEdit(undefined);refresh('Period saved');}} onSave={data=>api(edit?'/admin/periods/'+edit.id:'/admin/periods',edit?'PATCH':'POST',{name:value(data,'name'),kind:value(data,'kind'),start:value(data,'start'),end:value(data,'end')})}>
        <Field label="Period name"><input name="name" required maxLength={160} defaultValue={edit?.name}/></Field>
        <Field label="Period type"><select name="kind" defaultValue={edit?.kind}>{periodKinds.map(kind=><option key={kind}>{kind}</option>)}</select></Field>
        <Field label="Start date"><input key={'start'+offset} name="start" type="date" required defaultValue={edit?.start??suggestion.start}/></Field>
        <Field label="End date"><input key={'end'+offset} name="end" type="date" required defaultValue={edit?.end??suggestion.end}/></Field>
      </SaveForm>
    </Modal>}
    {remove&&<DeleteDialog name={remove.name} path={'/admin/periods/'+remove.id} close={()=>setRemove(null)} onDone={()=>{setRemove(null);refresh('Period deleted');}}><p className="wide">This period will disappear from reporting filters. Saved records will be retained.</p></DeleteDialog>}
  </>;
}
function Organisation({workspace,refresh}:SettingsProps) {
  return <><div className="panel-heading"><div><h2>Branding and reporting calendar</h2><p>Changes apply to this organisation.</p></div></div>
    <div className="settings-form"><SaveForm onDone={()=>refresh('Organisation settings saved')} onSave={data=>api('/admin/settings','PUT',{
      name:value(data,'name'),logoUrl:value(data,'logoUrl')||null,fiscalStartMonth:Number(value(data,'fiscalStartMonth')),fortnightAnchor:value(data,'fortnightAnchor')
    })}>
      <Field label="Organisation name"><input name="name" required defaultValue={workspace.organisation} maxLength={160}/></Field>
      <Field label="Logo URL (HTTPS)"><input name="logoUrl" type="url" defaultValue={workspace.settings.logoUrl??''}/></Field>
      <Field label="Financial year starts in"><select name="fiscalStartMonth" defaultValue={workspace.settings.fiscalStartMonth}>
        {Array.from({length:12},(_,index)=><option key={index} value={index+1}>{new Intl.DateTimeFormat('en-SG',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,index,1)))}</option>)}</select></Field>
      <Field label="Fortnight anchor date"><input name="fortnightAnchor" type="date" required defaultValue={workspace.settings.fortnightAnchor}/></Field>
    </SaveForm></div></>;
}
