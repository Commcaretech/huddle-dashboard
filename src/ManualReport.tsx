import { useState } from 'react';
import { areaLabels } from '../shared/reporting.js';
import { assessmentNames, assessmentStatus, manualReports } from '../shared/manual-reporting.js';
import { api, dateLabel, type Centre, type Entry, type Period, type Report } from './api';
import { Badge, Field, Modal, SaveForm, value } from './ui';
import { CsvUpload } from './CsvUpload';
import { DemographicBreakdowns, DerivedInsights, formatFigure, ManualStatCards } from './StatCards';
import { buildManualCards } from './manual-cards';

const number = new Intl.NumberFormat('en-SG',{maximumFractionDigits:4});

export function ManualReport({tab,report,centres,period,presenting,compare,editable,remove,refresh}:{
  tab:string;report:Report;centres:Centre[];period:Period;presenting:boolean;compare:boolean;editable:boolean;
  remove:(row:Entry)=>void;refresh:(message:string)=>void;
}) {
  const [form,setForm]=useState<{category:string;row?:Entry}|null>(null);
  const groups=manualReports[tab];
  if (!groups || (presenting&&!report.manual.length)) return null;
  const renderRows=(rows:Entry[])=>rows.map(row=>{
    const group=groups.find(item=>item.category===row.category);
    if (!group) return null;
    const centre=centres.find(item=>item.id===row.centreId);
    const health=tab==='health-data';
    const risk=health?assessmentStatus(row.details):null;
    const showMeasure=(key:string,label:string)=>{const raw=row.details[key];const numeric=typeof raw==='string'&&raw.trim()!==''&&Number.isFinite(Number(raw));return <div key={key}><dt>{label}</dt><dd>{numeric?formatFigure(Number(raw)):String(raw)}</dd></div>};
    return <article className="entry-card" key={row.id}>
      <div className="entry-heading"><div><div className="entry-meta">{centre?.name} · {row.category} · {dateLabel(row.date)}{row.dueDate&&' – '+dateLabel(row.dueDate)}</div>
        <h3>{assessmentNames[row.category as keyof typeof assessmentNames]??row.title}</h3></div>
        {risk&&<Badge tone={risk}>{risk==='green'?'Green':risk==='amber'?'Amber':'Red'}</Badge>}</div>
      <dl className="details">{group.fields.filter(field=>row.details[field.key]!==undefined&&row.details[field.key]!=='').map(field=>showMeasure(field.key,field.label))}
        {row.category==='Training coverage'&&<div><dt>Staff trained / eligible headcount</dt><dd>{formatFigure(Number(row.details.trained))} / {formatFigure(Number(row.details.headcount))}{Number(row.details.headcount)>0?' ('+number.format(Number(row.details.trained)/Number(row.details.headcount)*100)+'%)':''}</dd></div>}
      </dl>
      {tab==='kpi-performance'&&<KpiTrend row={row} report={report}/>}
      {editable&&centre?.active&&<div className="entry-buttons"><button onClick={()=>setForm({category:row.category,row})}>Edit</button><button onClick={()=>remove(row)}>Delete</button></div>}
    </article>;
  });
  const cards=buildManualCards(tab,report.manual,centres);
  const headline=presenting||cards.length>0;
  const rawList=!report.manual.length?null:presenting&&compare&&!cards.length?
    <div className="area-comparison">{(['Bukit Batok','Nanyang','Other'] as const).map(area=>{
      const rows=report.manual.filter(row=>centres.some(centre=>centre.id===row.centreId&&centre.area===area));
      if (area==='Other'&&!rows.length) return null;
      return <section key={area}><h3>{areaLabels[area]}</h3>{rows.length?renderRows(rows):<p className="muted">No figures.</p>}</section>;
    })}</div>:<div className="entry-list">{renderRows(report.manual)}</div>;
  return <section className="panel report-panel">
    <div className="panel-heading"><h2>{cards.length?'Headline figures':'Figures'}</h2></div>
    <ManualStatCards tab={tab} rows={report.manual} centres={centres} />
    <DerivedInsights tab={tab} rows={report.manual} centres={centres} />
    <DemographicBreakdowns rows={report.manual} centres={centres} />
    {!report.manual.length&&<p className="muted section-note">No figures yet{editable?' — import a CSV below.':'.'}</p>}
    {!headline&&rawList}
    {presenting&&!cards.length&&rawList}
    {editable&&!presenting&&<details className="manage-figures">
      <summary>Import or manage figures</summary>
      <CsvUpload tab={tab} period={period} centres={centres.filter(centre=>centre.active)} existing={report.manual} refresh={refresh} />
      <div className="manual-add">
        <p className="muted">Or add one figure manually:</p>
        <div className="entry-buttons">{groups.map(group=><button key={group.category} onClick={()=>setForm({category:group.category})}>Add {group.label}</button>)}</div>
      </div>
      {report.manual.length>0&&<><h3 className="manage-heading">Saved figures</h3>{rawList}</>}
    </details>}
    {form&&<Modal title={`${form.row?'Edit':'Add'} ${groups.find(group=>group.category===form.category)?.label}`} close={()=>setForm(null)}>
      <ManualForm tab={tab} category={form.category} row={form.row} period={period} centres={centres.filter(centre=>centre.active)} done={()=>{setForm(null);refresh('Figures saved');}}/>
    </Modal>}
  </section>;
}

function KpiTrend({row,report}:{row:Entry;report:Report}) {
  const earlier=report.historicalPeriods.map(period=>({period,entry:report.history.find(item=>
    item.periodId===period.id&&item.centreId===row.centreId&&item.title.toLowerCase()===row.title.toLowerCase()&&item.details.unit===row.details.unit&&item.details.actual)}));
  const previous=earlier.find(item=>item.entry);
  const target=Number(row.details.target);
  const actual=Number(row.details.actual);
  if (!previous&&!(row.details.actual&&target>0)) return null;
  return <div className="kpi-trend">
    {row.details.actual&&target>0&&<p><progress aria-label={`${row.title} target attainment`} value={Math.max(0,Math.min(actual,target))} max={target}/> {formatFigure(actual/target*100)}% of target</p>}
    {previous?.entry&&<p>Previous period · {formatFigure(Number(previous.entry.details.actual))} {String(row.details.unit)}</p>}
    {earlier.some(item=>item.entry)&&<ol className="trend-values" aria-label="KPI actuals over time">{[...earlier].reverse().filter(item=>item.entry).map(({period,entry})=><li key={period.id}>{dateLabel(period.end)} <strong>{formatFigure(Number(entry?.details.actual))}</strong></li>)}{row.details.actual&&<li>Selected period <strong>{formatFigure(actual)}</strong></li>}</ol>}
  </div>;
}

function ManualForm({tab,category,row,period,centres,done}:{tab:string;category:string;row?:Entry;period:Period;centres:Centre[];done:()=>void}) {
  const group=manualReports[tab].find(item=>item.category===category)!;
  const fixedTitle=assessmentNames[category as keyof typeof assessmentNames]??(['Centre totals','H.ART','Training coverage'].includes(category)?category:undefined);
  const titleLabel=category==='Leave'?'Leave type or reference':category==='Staffing'?'Staff role':category==='Platform'?'Platform':category==='GT'||category==='LC'?'Full assessment name':category==='KPI'?'KPI name':category==='Age group'?'Age band':category==='Gender'?'Gender category':category==='Ethnicity'?'Ethnicity group':category==='Language'?'Language group':category==='CFS'?'CFS band':category==='Marital status'?'Marital status group':'Measure name';
  return <SaveForm onDone={done} onSave={data=>api(row?'/entries/'+row.id:'/entries',row?'PATCH':'POST',{
    kind:'manual',tab,category,centreId:value(data,'centreId'),periodId:row?.periodId??period.id,title:fixedTitle??value(data,'title'),
    date:value(data,'date'),dueDate:value(data,'dueDate')||null,details:Object.fromEntries(group.fields.map(field=>[field.key,value(data,field.key)]))
  })}>
    <Field label="Centre"><select name="centreId" required defaultValue={row?.centreId??(centres.length===1?centres[0].id:'')}><option value="" disabled>Select a centre</option>{centres.map(centre=><option key={centre.id} value={centre.id}>{centre.name}</option>)}</select></Field>
    {!fixedTitle&&<Field label={titleLabel}><input name="title" required maxLength={160} defaultValue={row?.title}/></Field>}
    <Field label={category==='Leave'?'Leave start':'As of date'}><input type="date" name="date" required defaultValue={row?.date??period.end}/></Field>
    {category==='Leave'&&<Field label="Leave end"><input type="date" name="dueDate" required defaultValue={row?.dueDate??row?.date??period.end}/></Field>}
    {group.fields.map(field=>{
      const scale=category==='SPPB'?12:category==='MMSE'?30:undefined;
      const scored=scale!==undefined&&['average','amber','green'].includes(field.key);
      return <Field key={field.key} label={field.label}>{field.key==='direction'?
        <select name={field.key} defaultValue={String(row?.details[field.key]??'')}><option value="">Select direction</option><option>Higher is better</option><option>Lower is better</option></select>:
        <input name={field.key} type={field.type==='count'||field.type==='decimal'?'number':'text'} required={field.required}
          min={field.type==='count'||scored?0:undefined} max={scored?scale:undefined} step={field.type==='decimal'?0.0001:undefined} maxLength={160}
          readOnly={field.key==='unit'&&scale!==undefined} defaultValue={String(row?.details[field.key]??(field.key==='unit'&&scale!==undefined?'points':''))}/>}</Field>;
    })}
  </SaveForm>;
}
