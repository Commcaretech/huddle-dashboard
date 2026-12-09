import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { actionStatuses, priorities, tabs } from '../shared/reporting.js';
import { api, canWrite, dateLabel, params, type Action, type Period, type Workspace } from './api';
import { Badge, DeleteDialog, Empty, Failure, Field, Loading, Modal, PageControls, SaveForm, value } from './ui';

type History = {id:string;createdAt:string;changes:{status:string;progress?:number;evidence?:string;event?:string}};
export function Actions({workspace,centreId,area,period,refresh}:{workspace:Workspace;centreId:string;area:string;period?:Period;refresh:(message:string)=>void}) {
  const [page,setPage]=useState(1);
  const [status,setStatus]=useState('Open actions');
  const [owner,setOwner]=useState('');
  const [priority,setPriority]=useState('');
  const [tab,setTab]=useState('');
  const [due,setDue]=useState('');
  const [edit,setEdit]=useState<Action|null>(null);
  const [complete,setComplete]=useState<Action|null>(null);
  const [remove,setRemove]=useState<Action|null>(null);
  const [add,setAdd]=useState(false);
  const [history,setHistory]=useState<Action|null>(null);
  const query = useQuery({queryKey:['actions',centreId,area,period?.id,page,status,owner,priority,tab,due],queryFn:()=>api<{rows:Action[];hasMore:boolean}>(
    '/actions'+params({centreId,area,periodId:period?.id,page,status,owner,priority,tab,due})
  )});
  const records=query.data?.rows??[];
  const centres=workspace.centres.filter(item=>item.active&&(!centreId||item.id===centreId)&&(!area||item.area===area));
  const editable=canWrite(workspace.user.role);
  const change=(setter:(value:string)=>void)=>(event:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>{setter(event.target.value);setPage(1);};
  return <>
    <div className="page-title"><div><div className="eyebrow">Meeting workspace</div><h1>Outstanding Actions</h1><p>Follow up on decisions and unresolved actions across reporting periods.</p></div></div>
    <div className="panel report-panel"><div className="panel-heading"><div><h2>Meeting actions</h2><p>{period?'Includes unresolved actions from earlier reporting periods.':'Showing all reporting periods.'}</p></div>{editable&&period&&centres.length>0&&<button className="primary" onClick={()=>setAdd(true)}>Add action</button>}</div>
      <div className="toolbar">
        <select aria-label="Action status" value={status} onChange={change(setStatus)}>{['Open actions','All actions',...actionStatuses].map(item=><option key={item}>{item}</option>)}</select>
        <input aria-label="Filter by owner" placeholder="Filter by owner" value={owner} onChange={change(setOwner)} maxLength={160}/>
        <select aria-label="Action priority" value={priority} onChange={change(setPriority)}><option value="">All priorities</option>{priorities.map(item=><option key={item}>{item}</option>)}</select>
        <select aria-label="Originating reporting tab" value={tab} onChange={change(setTab)}><option value="">All reporting tabs</option>{tabs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <label className="inline-field">Due by <input aria-label="Due by" type="date" value={due} onChange={change(setDue)}/></label>
      </div>
      {query.isPending?<Loading/>:query.isError?<Failure error={query.error}/>:records.length?<div className="table-wrap"><table><thead><tr><th>Action</th><th>Owner</th><th>Due date</th><th>Source page</th><th>Priority</th><th>Status</th><th>Progress</th><th>Manage</th></tr></thead>
      <tbody>{records.map(row=><tr key={row.id}><td><strong>{row.description}</strong><p>{workspace.centres.find(item=>item.id===row.centreId)?.name} · {row.periodName}</p><p>Assigned {dateLabel(row.createdAt)}{row.completedAt?' · Completed '+dateLabel(row.completedAt):''}</p>{row.carriedForward&&<Badge tone="amber">Carried forward</Badge>}</td>
        <td>{row.owner}</td><td>{dateLabel(row.dueDate)}{row.overdue&&<div><Badge tone="red">Overdue</Badge></div>}</td><td>{tabs.find(item=>item.id===row.tab)?.name}</td><td>{row.priority}</td><td>{row.status}</td><td><progress value={row.progress} max={100} aria-label="Action progress"/> {row.progress}%</td>
        <td><div className="entry-buttons">{editable&&centres.some(item=>item.id===row.centreId)&&<><button onClick={()=>setEdit(row)}>Edit</button>{row.status!=='Completed'&&<button onClick={()=>setComplete(row)}>Complete</button>}<button onClick={()=>setRemove(row)}>Delete</button></>}<button onClick={()=>setHistory(row)}>History</button></div></td>
      </tr>)}</tbody></table></div>:<Empty title="No actions match this selection"/>}
      <PageControls page={page} more={query.data?.hasMore??false} onChange={setPage}/>
    </div>
    {add&&period&&<Modal title="Add action" close={()=>setAdd(false)}><SaveForm onSave={data=>api('/actions','POST',{...readDetails(data),centreId:value(data,'centreId'),periodId:period.id})} onDone={()=>{setAdd(false);setPage(1);refresh('Action added');}}>
      <Field label="Centre"><select name="centreId" required defaultValue={centres.length===1?centres[0].id:''}><option value="" disabled>Select a centre</option>{centres.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <ActionFields/>
    </SaveForm></Modal>}
    {edit && <Modal title="Edit action" close={()=>setEdit(null)}><ActionForm action={edit} canReopen={workspace.user.role!=='centre_staff'} done={()=>{setEdit(null);refresh('Action updated');}}/></Modal>}
    {complete&&<Modal title="Complete action" close={()=>setComplete(null)}><p>{complete.description}</p><SaveForm label="Complete" onSave={data=>api('/actions/'+complete.id,'PATCH',{status:'Completed',progress:100,evidence:value(data,'evidence')})} onDone={()=>{setComplete(null);setPage(1);refresh('Action completed');}}><Field label="Completion evidence" wide><textarea name="evidence" required maxLength={4000} defaultValue={complete.evidence}/></Field></SaveForm></Modal>}
    {remove&&<DeleteDialog name={remove.description} path={'/actions/'+remove.id} close={()=>setRemove(null)} onDone={()=>{setRemove(null);setPage(1);refresh('Action deleted');}}/>}
    {history && <Modal title="Action history" close={()=>setHistory(null)}><p>{history.description}</p><HistoryList id={history.id}/></Modal>}
  </>;
}
function readDetails(data:FormData) {
  return Object.fromEntries(['description','owner','tab','dueDate','priority'].map(key=>[key,value(data,key)]));
}
function ActionFields({action}:{action?:Action}) {
  return <>
    <Field label="Action" wide><textarea name="description" required maxLength={4000} defaultValue={action?.description}/></Field>
    <Field label="Owner"><input name="owner" required maxLength={160} defaultValue={action?.owner}/></Field>
    <Field label="Source page"><select name="tab" required defaultValue={action?.tab??''}><option value="" disabled>Select a page</option>{tabs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
    <Field label="Due date"><input name="dueDate" type="date" required defaultValue={action?.dueDate}/></Field>
    <Field label="Priority"><select name="priority" defaultValue={action?.priority??'Normal'}>{priorities.map(item=><option key={item}>{item}</option>)}</select></Field>
  </>;
}
function ActionForm({action,canReopen,done}:{action:Action;canReopen:boolean;done:()=>void}) {
  const [status,setStatus]=useState(action.status);
  const [progress,setProgress]=useState(action.progress);
  return <SaveForm onDone={done} onSave={data=>api('/actions/'+action.id,'PATCH',{status,progress,evidence:value(data,'evidence'),details:readDetails(data)})}>
    <ActionFields action={action}/>
    <Field label="Status"><select value={status} onChange={event=>{const next=event.target.value;setStatus(next);setProgress(next==='Completed'?100:Math.min(progress,99));}}>
      {actionStatuses.filter(item=>action.status!=='Completed'||canReopen||item==='Completed').map(item=><option key={item}>{item}</option>)}</select></Field>
    <Field label="Progress (%)"><input type="number" required min={0} max={status==='Completed'?100:99} disabled={status==='Completed'} value={progress} onChange={event=>setProgress(event.target.valueAsNumber)}/></Field>
    <Field label="Completion evidence" wide><textarea required={status==='Completed'} name="evidence" defaultValue={action.evidence} maxLength={4000}/></Field>
  </SaveForm>;
}
function HistoryList({id}:{id:string}) {
  const history=useQuery({queryKey:['history',id],queryFn:()=>api<History[]>('/actions/'+id+'/history')});
  if (history.isPending) return <Loading/>;
  if (history.isError) return <Failure error={history.error}/>;
  return <ul className="history">{history.data.map(event=><li key={event.id}><strong>{event.changes.event??event.changes.status}</strong> · {dateLabel(event.createdAt)}{event.changes.progress!==undefined&&' · '+event.changes.progress+'%'}{event.changes.evidence&&<p>{event.changes.evidence}</p>}</li>)}</ul>;
}
