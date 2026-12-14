import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {api,dateLabel,monthLabel,params} from './api';
import {useIntegrationAccess} from './integration-access';
import type {MetricDefinition} from './IntegrationSources';
import {Badge,Empty,Failure,Loading} from './ui';

export const glowReportTabs=['kpi-performance','participant-profiles','health-data','fitness','hart'];
type Range={from:string;to:string};
type Band={label?:string;value?:number;sourceDefinition?:string;score?:number;people?:number};
type Metric={value:number|Band[]|null;unit:string;status:'available'|'missing'|'suppressed';numerator?:number|null;denominator?:number|null};
type Cells=Record<string,Metric>;
type Row={id:string;name?:string;rank?:number;primaryDomain?:string;domains?:string[];subdomains?:string[];period?:string;partial?:boolean;
  from?:string;to?:string;source?:string;metric?:string;programme?:string|null;metrics:Cells;previous?:Cells|null;reportedMonths?:number;selectedMonths?:number;
  monthly?:{month:string;metrics?:Cells;reportedTotal?:Metric;final?:boolean|null}[];linked?:Cells;linkedMonthly?:{month:string;records:number}[]|null};
type Dataset={key:string;meta:{dataset:string;classification?:string;status?:string;coverageStatus?:string;period:Range;metrics?:Cells;
  previous?:Range&{metrics:Cells};dataLastUpdatedAt?:string|null};rows:Row[];definitions:MetricDefinition[];truncated:boolean};
type Report={
  source:string;centreName:string;window:{start:string;end:string};partial:boolean;datasets:Dataset[];reason?:string;stale?:boolean;disabled?:boolean;syncedAt?:string;
};
const labels:Record<string,string>={
  summary:'Period performance','summary:year-ago':'Same dates one year earlier','summary:ytd':'Year to date','summary:ytd-ago':'Equivalent year to date one year earlier',
  kpis:'Saved KPI targets and attainment',attendance:'Attendance and retention',membership:'Membership registry',demographics:'Demographic distributions',
  programmes:'Programme rankings',fitness:'Fitness participation','fitness:gym-tonic':'Gym Tonic participation',hart:'H.ART participation',
  'hart:approved-programmes':'Hub-approved H.ART programmes','health-assessments':'SPPB and Tanita','trends:month':'Monthly trends',
  'trends:quarter':'Quarterly trends','trends:year':'Annual trends'
};
const fmt=new Intl.NumberFormat('en-SG',{maximumFractionDigits:2});
const metricValue=(cell?:Metric)=>cell?.status==='suppressed'?'Suppressed':typeof cell?.value==='number'?fmt.format(cell.value)+' '+(cell.unit==='percent'?'%':cell.unit):'Unavailable';
const dateTime=(date:string)=>new Intl.DateTimeFormat('en-SG',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Singapore'}).format(new Date(date));
const titleFor=(defs:MetricDefinition[],id:string)=>defs.find(item=>item.id===id)?.displayName??id;

export function useIntegratedReport(tab:string,periodId:string,centreId:string,area:string) {
  const {key}=useIntegrationAccess();
  const enabled=!!key&&glowReportTabs.includes(tab);
  const query=useQuery({...integratedQuery(tab,periodId,centreId,area,key),enabled});
  return {data:enabled?query.data:undefined,error:enabled?query.error:null,pending:enabled&&query.isPending};
}
export function integratedQuery(tab:string,periodId:string,centreId:string,area:string,key:string) {
  return {queryKey:['integrated-report',tab,periodId,centreId,area,key],
    queryFn:()=>api<Report>('/integrations/report/'+tab+params({periodId,centreId,area}),'GET',undefined,key)};
}
function hasReleasedValue(value:unknown):boolean {
  if (!value || typeof value!=='object') return false;
  if ('status' in value && value.status==='available' && 'value' in value) {
    return typeof value.value==='number' || (Array.isArray(value.value)&&value.value.length>0);
  }
  return Object.values(value).some(hasReleasedValue);
}
export function IntegratedReport({tab,data,pending,error,presenting}:{tab:string;data?:Report;pending:boolean;error:unknown;presenting:boolean}) {
  if(pending)return <Loading/>;
  if(error)return presenting?null:<Failure error={error}/>;
  if(!data)return null;
  const datasets=presenting?data.datasets.filter(hasReleasedValue):data.datasets;
  if(!datasets.length)return null;
  const get=(key:string)=>datasets.find(dataset=>dataset.key===key);
  return <>
    <SourceCards tab={tab} report={data} presenting={presenting}/>
    <section className="panel report-panel">
    <div className="panel-heading"><div><h2>{data.centreName}</h2><p>{dateLabel(data.window.start)} – {dateLabel(data.window.end)}{data.partial?' · GLOW Bukit Batok only':''}</p></div>
      <Badge tone={data.stale?'amber':'neutral'}>{data.syncedAt?(data.stale?'Stale':'Synchronised'):'Unavailable'}</Badge></div>
    {(data.disabled||tab==='health-data')&&<div className="section-note muted">
      {data.disabled&&<p>Source disabled — showing the last snapshot.</p>}
      {tab==='health-data'&&<p>MMSE, GT and LC are unavailable from the source.</p>}
    </div>}
    <WhoWeReached dataset={get('demographics')}/>
    <ProgrammeOutcome datasets={datasets}/>
    <HealthOutcome dataset={get('health-assessments')}/>
    <MonthlyTrend dataset={get('trends:month')}/>
    {!presenting&&<details className="manage-figures detail-tables">
      <summary>Detail tables</summary>
      {data.syncedAt&&<p className="muted section-note">Source: {data.source} · synchronised {dateTime(data.syncedAt)}.</p>}
      {datasets.map(dataset=><DatasetReport key={dataset.key} dataset={dataset} open={false}/>)}
    </details>}
  </section></>;
}
const numeric=(cell?:Metric)=>cell?.status==='available'&&typeof cell.value==='number'?cell.value:null;
const demographicLabels:Record<string,string>={gender:'Gender',race:'Ethnicity',ages:'Age',language:'Language',clients:'Client status',boundary:'Catchment'};
function WhoWeReached({dataset}:{dataset?:Dataset}){
  const groups=Object.entries(demographicLabels).flatMap(([id,title])=>{
    const cell=dataset?.meta.metrics?.[id];
    if(!cell||cell.status!=='available'||!Array.isArray(cell.value)||!cell.value.length)return [];
    const bands=cell.value.map(band=>({label:band.label??String(band.score??''),count:band.value??band.people??0}))
      .filter(band=>band.label&&band.count>=0).sort((a,b)=>b.count-a.count);
    const total=bands.reduce((sum,band)=>sum+band.count,0);
    return bands.length&&total>0?[{id,title,total,bands}]:[];
  });
  if(!groups.length)return null;
  return <section className="insight-section" aria-label="Who we reached"><h3>Who we reached</h3>
    <div className="breakdown-grid">{groups.map(group=>{
      const max=Math.max(...group.bands.map(band=>band.count),1);
      return <article className="breakdown-card" key={group.id}>
        <h4>{group.title} <span className="muted">· {fmt.format(group.total)} people</span></h4>
        {group.bands.map(band=><div className="breakdown-row" key={band.label}>
          <span>{band.label}</span>
          <span className="stat-bar"><span style={{width:(band.count/max*100)+'%'}}/></span>
          <strong>{fmt.format(band.count)} · {fmt.format(band.count/group.total*100)}%</strong>
        </div>)}
      </article>;
    })}</div></section>;
}
function ProgrammeOutcome({datasets}:{datasets:Dataset[]}){
  const get=(key:string)=>datasets.find(dataset=>dataset.key===key);
  const attendance=get('attendance')?.meta.metrics;
  const summary=get('summary')?.meta.metrics;
  const yearAgo=get('summary:year-ago')?.meta.metrics;
  const outcomeMetrics:[string,string,Metric|undefined][]=[
    ['repeatRate','Repeat participation rate',attendance?.repeatRate??summary?.repeatRate],
    ['retentionRate','Retention rate',attendance?.retentionRate],
    ['frequency','Visits per participant',attendance?.frequency??summary?.frequency],
    ['multiProgramme','In more than one programme',attendance?.multiProgramme??summary?.multiProgramme],
    ['multiDomain','In more than one domain',attendance?.multiDomain??summary?.multiDomain],
    ['returning','Returning participants',attendance?.returning??summary?.returning],
    ['firstObserved','First observed participants',attendance?.firstObserved??summary?.firstObserved],
    ['minorityPct','Minority share',summary?.minorityPct],
    ['malePct','Male share',summary?.malePct]
  ];
  const cards=outcomeMetrics.flatMap(([key,label,cell])=>{
    const value=numeric(cell);
    return value===null||!cell?[]:[{key,label,value,unit:cell.unit}];
  });
  const yoy=['programmes','sessions','unique','attendance'].flatMap(id=>{
    const now=numeric(summary?.[id]);const before=numeric(yearAgo?.[id]);
    if(now===null||before===null||before===0)return [];
    const defs=get('summary')?.definitions??[];
    return [{id,label:titleFor(defs,id),change:(now-before)/before*100}];
  });
  const kpiRows=(get('kpis')?.rows??[]).filter(row=>numeric(row.metrics.attainment)!==null||numeric(row.metrics.actual)!==null);
  const programmes=[...(get('programmes')?.rows??[])]
    .filter(row=>numeric(row.metrics.attendance)!==null)
    .sort((a,b)=>(numeric(b.metrics.attendance)??0)-(numeric(a.metrics.attendance)??0)).slice(0,5);
  if(!cards.length&&!yoy.length&&!kpiRows.length&&!programmes.length)return null;
  const maxProgramme=Math.max(...programmes.map(row=>numeric(row.metrics.attendance)??0),1);
  return <section className="insight-section" aria-label="Programme outcome"><h3>Programme outcome</h3>
    {!!cards.length&&<div className="insight-grid">{cards.map(card=>
      <article className="insight-card" key={card.key}><h4>{card.label}</h4>
        <p className="insight-value">{fmt.format(card.value)} <span className="stat-unit">{card.unit==='percent'?'%':card.unit}</span></p>
      </article>)}</div>}
    {!!yoy.length&&<p className="insight-areas yoy-line">Year on year: {yoy.map(item=>
      <span key={item.id}>{item.label} <strong>{item.change>=0?'+':''}{fmt.format(item.change)}%</strong></span>)}</p>}
    {!!kpiRows.length&&<div className="breakdown-grid">{kpiRows.map(row=>{
      const attainment=numeric(row.metrics.attainment);
      return <article className="breakdown-card" key={row.id}><h4>{rowLabel(row)}</h4>
        <p className="insight-value">{metricValue(row.metrics.actual)}{numeric(row.metrics.target)!==null&&<span className="stat-unit"> of {metricValue(row.metrics.target)}</span>}</p>
        {attainment!==null&&<><span className="stat-bar"><span style={{width:Math.min(100,attainment)+'%'}}/></span>
        <p className="insight-note">{fmt.format(attainment)}% of target</p></>}
      </article>;
    })}</div>}
    {!!programmes.length&&<article className="breakdown-card top-programmes"><h4>Top programmes by attendance</h4>
      {programmes.map(row=><div className="breakdown-row" key={row.id}>
        <span>{rowLabel(row)}</span>
        <span className="stat-bar"><span style={{width:((numeric(row.metrics.attendance)??0)/maxProgramme*100)+'%'}}/></span>
        <strong>{fmt.format(numeric(row.metrics.attendance)??0)} entries{numeric(row.metrics.unique)!==null?' · '+fmt.format(numeric(row.metrics.unique)??0)+' people':''}</strong>
      </div>)}
    </article>}
  </section>;
}
function HealthOutcome({dataset}:{dataset?:Dataset}){
  const sppb=dataset?.rows.find(row=>row.id==='SPPB');
  if(!sppb)return null;
  const cells={...sppb.metrics,...sppb.linked};
  const parts:[string,string][]=[['increased','Improved'],['unchanged','Maintained'],['decreased','Declined']];
  const values=parts.flatMap(([id,label])=>{
    const value=numeric(cells[id]);
    return value===null?[]:[{id,label,value}];
  });
  const comparable=numeric(cells.comparable);
  const coverage=cells.coverage;
  if(!values.length&&numeric(coverage)===null)return null;
  const total=values.reduce((sum,item)=>sum+item.value,0);
  const max=Math.max(...values.map(item=>item.value),1);
  return <section className="insight-section" aria-label="Health outcome"><h3>Health outcome — SPPB</h3>
    <article className="breakdown-card">
      {values.map(item=><div className="breakdown-row" key={item.id}>
        <span>{item.label}</span>
        <span className="stat-bar"><span style={{width:(item.value/max*100)+'%'}}/></span>
        <strong>{fmt.format(item.value)}{total>0?' · '+fmt.format(item.value/total*100)+'%':''}</strong>
      </div>)}
      <p className="insight-note">{comparable!==null?fmt.format(comparable)+' comparable seniors. ':''}
        {numeric(coverage)!==null?'Assessment coverage '+metricValue(coverage)+(coverage?.numerator!=null&&coverage?.denominator!=null?' ('+fmt.format(coverage.numerator)+' / '+fmt.format(coverage.denominator)+')':'')+'.':''}</p>
    </article></section>;
}
function MonthlyTrend({dataset}:{dataset?:Dataset}){
  const rows=(dataset?.rows??[]).filter(row=>row.period&&numeric(row.metrics.attendance)!==null);
  if(rows.length<2)return null;
  const max=Math.max(...rows.map(row=>numeric(row.metrics.attendance)??0),1);
  return <section className="insight-section" aria-label="Monthly attendance"><h3>Monthly attendance</h3>
    <article className="breakdown-card trend-card">
      {rows.map(row=><div className="breakdown-row" key={row.id}>
        <span>{monthLabel(row.period!)}</span>
        <span className="stat-bar"><span style={{width:((numeric(row.metrics.attendance)??0)/max*100)+'%'}}/></span>
        <strong>{fmt.format(numeric(row.metrics.attendance)??0)} entries{numeric(row.metrics.unique)!==null?' · '+fmt.format(numeric(row.metrics.unique)??0)+' people':''}</strong>
      </div>)}
    </article></section>;
}
export const hasIntegratedData=(data?:Report)=>data?.datasets.some(hasReleasedValue)??false;
function SourceCards({tab,report,presenting}:{tab:string;report:Report;presenting:boolean}){
  const get=(key:string)=>report.datasets.find(dataset=>dataset.key===key);
  function from(key:string,id:string){
    const dataset=get(key);
    return {label:titleFor(dataset?.definitions??[],id),cell:dataset?.meta.metrics?.[id]};
  }
  const health=get('health-assessments')?.rows;
  const sppb=health?.find(row=>row.id==='SPPB');
  const tanita=health?.find(row=>row.id==='TANITA');
  const gym=get('fitness:gym-tonic')??(get('fitness')?.meta.classification==='Gym Tonic'?get('fitness'):undefined);
  const cards=tab==='kpi-performance'?[from('summary','programmes'),from('summary','sessions'),from('summary','unique'),from('summary','attendance')]:
    tab==='participant-profiles'?[from('membership','registered'),from('attendance','unique'),from('attendance','attendance'),from('attendance','repeat')]:
    tab==='health-data'?[{label:'Reported SPPB assessments',cell:sppb?.metrics.reportedTotal},{label:'SPPB assessment coverage',cell:sppb?.linked?.coverage},
      {label:'Reported Tanita assessments',cell:tanita?.metrics.reportedTotal}]:
    tab==='fitness'?[from('fitness','programmes'),from('fitness','sessions'),from('fitness','unique'),{label:'Gym Tonic attendance entries',cell:gym?.meta.metrics?.attendance}]:
    [from('hart','programmes'),from('hart','sessions'),from('hart','unique'),from('hart','attendance')];
  const shown=cards.filter(card=>card.cell&&(!presenting||hasReleasedValue(card.cell)));
  return shown.length>0&&<section className="indicator-grid" aria-label="Headline figures">{shown.map(card=>
    <div className="indicator panel" key={card.label}><h2>{card.label}</h2><strong className="indicator-value">{metricValue(card.cell)}</strong>
    </div>)}</section>;
}
function DatasetReport({dataset,open}:{dataset:Dataset;open:boolean}){
  const [chart,setChart]=useState(false);
  const [percent,setPercent]=useState(false);
  const [chartMetric,setChartMetric]=useState('attendance');
  const {key,meta,rows,definitions}=dataset;
  const ranked=rows.some(row=>row.rank!==undefined);
  const trend=key.startsWith('trends:');
  const health=key==='health-assessments';
  const selectable=definitions.filter(item=>rows.some(row=>typeof row.metrics[item.id]?.value==='number'));
  return <details className="settings-form" open={open}>
    <summary><strong>{labels[key]??key}{meta.classification?' · '+meta.classification:''}</strong></summary>
    {meta.period&&<p>{dateLabel(meta.period.from)} to {dateLabel(meta.period.to)}{meta.coverageStatus==='partial'?' · partial source coverage':''}</p>}
    {meta.dataLastUpdatedAt&&<p>Source updated {dateTime(meta.dataLastUpdatedAt)}</p>}
    {meta.status==='missing'||meta.coverageStatus==='missing'?<p>No observed source coverage for this selection.</p>:null}
    {(key==='demographics'||key==='attendance')&&<label className="checkbox"><input type="checkbox" checked={percent} onChange={event=>setPercent(event.target.checked)}/>Show share of released, non-overlapping bands</label>}
    {meta.metrics&&<MetricTable cells={meta.metrics} definitions={definitions} percent={percent} prior={meta.previous}/>}
    {(ranked||trend)&&!!selectable.length&&<div className="entry-buttons">
      <button type="button" onClick={()=>setChart(!chart)}>{chart?'Show table':'Show chart'}</button>
      {chart&&<select aria-label="Chart metric" value={selectable.some(item=>item.id===chartMetric)?chartMetric:selectable[0].id} onChange={event=>setChartMetric(event.target.value)}>
        {selectable.map(item=><option key={item.id} value={item.id}>{item.displayName}</option>)}</select>}
    </div>}
    {chart&&selectable.length>0?<MetricChart rows={rows} definition={selectable.find(item=>item.id===chartMetric)??selectable[0]}/>:
      health?rows.map(row=><HealthGroup key={row.id} row={row} definitions={definitions}/>):
      rows.length>0?<RowsTable rows={rows} definitions={definitions} ranked={ranked}/>:null}
    {dataset.truncated&&<p>Showing the first 150 detail rows for this dataset.</p>}
  </details>;
}
function MetricTable({cells,definitions,percent=false,prior}:{cells:Cells;definitions:MetricDefinition[];percent?:boolean;prior?:Range&{metrics:Cells}}){
  return <div className="table-wrap"><table><thead><tr><th>Metric</th><th>Value</th>{prior&&<th>Previous equivalent period · {dateLabel(prior.from)} to {dateLabel(prior.to)}</th>}<th>Definition</th></tr></thead>
    <tbody>{Object.entries(cells).map(([id,cell])=><tr key={id}><td>{titleFor(definitions,id)}</td>
      <td>{Array.isArray(cell.value)?<Distribution cell={cell} showShare={percent&&id!=='language'&&id!=='scoreDistribution'}/>:<>
        {metricValue(cell)}{cell.numerator!=null&&cell.denominator!=null&&<p>{fmt.format(cell.numerator)} / {fmt.format(cell.denominator)}</p>}</>}</td>
      {prior&&<td>{metricValue(prior.metrics[id])}</td>}<td>{definitions.find(item=>item.id===id)?.methodology??'Source-reported'}</td></tr>)}</tbody>
  </table></div>;
}
function Distribution({cell,showShare}:{cell:Metric;showShare:boolean}){
  const bands=Array.isArray(cell.value)?cell.value:[];
  const total=bands.reduce((sum,band)=>sum+(band.value??band.people??0),0);
  return bands.length?<ul>{bands.map((band,index)=>{
    const label=band.label??(band.sourceDefinition??'')+' '+String(band.score??'');
    const count=band.value??band.people??0;
    return <li key={label+index}>{label}: {showShare&&total?fmt.format(count/total*100)+'% of released bands':fmt.format(count)+' '+cell.unit}</li>;
  })}</ul>:<span>No released bands</span>;
}
function rowLabel(row:Row){
  return row.name??(row.period?monthLabel(row.period):undefined)??(row.metric?row.metric+' · '+row.source:row.id);
}
function RowsTable({rows,definitions,ranked}:{rows:Row[];definitions:MetricDefinition[];ranked:boolean}){
  const preferred=ranked?['attendance','unique','allAges','sessions']:['attendance','unique','sessions','actual','target','attainment'];
  const ids=[...new Set(rows.flatMap(row=>Object.keys(row.metrics)))];
  const shown=ids.filter(id=>preferred.includes(id));
  return <div className="table-wrap"><table><thead><tr><th>{ranked?'Programme':'Period or KPI scope'}</th>{shown.map(id=><th key={id}>{titleFor(definitions,id)}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}><td><strong>{row.rank?row.rank+'. ':''}{rowLabel(row)}</strong>
      {row.from&&row.to&&<p>{dateLabel(row.from)} to {dateLabel(row.to)}{row.partial?' · partial':''}</p>}
      {row.domains&&<p>{row.domains.join(', ')}{row.subdomains?.length?' · '+row.subdomains.join(', '):''}</p>}
      {row.programme&&!ranked&&<p>Programme scope: {row.programme}</p>}
      <details><summary>Metric details{row.monthly?.length?' and trends':''}</summary><MetricTable cells={row.metrics} definitions={definitions}/>
        {row.previous&&<><p>Previous equivalent period</p><MetricTable cells={row.previous} definitions={definitions}/></>}
        {row.monthly?.length?<ul>{row.monthly.map(month=><li key={month.month}>{monthLabel(month.month)} · {metricValue(month.metrics?.attendance)}</li>)}</ul>:null}
      </details></td>{shown.map(id=><td key={id}>{metricValue(row.metrics[id])}</td>)}</tr>)}</tbody></table></div>;
}
function MetricChart({rows,definition}:{rows:Row[];definition:MetricDefinition}){
  const plotted=rows.filter(row=>typeof row.metrics[definition.id]?.value==='number').slice(0,30);
  const max=Math.max(1,...plotted.map(row=>Number(row.metrics[definition.id].value)));
  return <figure><figcaption>{definition.displayName} · {definition.unit} · up to 30 released rows</figcaption>
    {plotted.map(row=><div className="entry-buttons" key={row.id}><span>{rowLabel(row)}</span>
      <meter min={0} max={max} value={Number(row.metrics[definition.id].value)} aria-label={rowLabel(row)+' '+definition.displayName}/>
      <span>{metricValue(row.metrics[definition.id])}</span></div>)}</figure>;
}
function HealthGroup({row,definitions}:{row:Row;definitions:MetricDefinition[]}){
  return <section><h3>{row.id==='TANITA'?'Tanita':row.id}</h3>
    <p>Reported months: {row.reportedMonths??'Unavailable'} of {row.selectedMonths??'Unavailable'}.</p>
    <MetricTable cells={row.metrics} definitions={definitions}/>
    {!!row.monthly?.length&&<details><summary>Reported monthly assessment totals</summary><ul>{row.monthly.map(item=><li key={item.month}>{monthLabel(item.month)} · {metricValue(item.reportedTotal)}{item.final?' · final':''}</li>)}</ul></details>}
    {row.linked&&Object.keys(row.linked).length>0&&<details open><summary>Approved linked SPPB aggregates</summary><MetricTable cells={row.linked} definitions={definitions}/></details>}
    {!!row.linkedMonthly?.length&&<details><summary>Approved linked SPPB trend</summary><ul>{row.linkedMonthly.map(item=><li key={item.month}>{monthLabel(item.month)} · {item.records} records</li>)}</ul></details>}
  </section>;
}
