/** @typedef {{key:string,label:string,type:'count'|'decimal'|'text',required?:boolean}} ManualField */
/** @type {Record<string,{category:string,label:string,fields:ManualField[]}[]>} */
export const manualReports = {
  'kpi-performance': [{category:'KPI',label:'KPI',fields:[
    {key:'actual',label:'Actual',type:'decimal'}, {key:'target',label:'Target',type:'decimal'}, {key:'unit',label:'Unit',type:'text',required:true}
  ]}],
  'participant-profiles': [
    {category:'Centre totals',label:'participant counts',fields:[
      {key:'registered',label:'Registered members',type:'count'}, {key:'unique',label:'Unique active participants',type:'count'},
      {key:'attendance',label:'Attendance entries',type:'count'}, {key:'repeat',label:'Repeat participants',type:'count'},
      {key:'new',label:'New participants',type:'count'}, {key:'returning',label:'Returning participants',type:'count'}
    ]},
    {category:'Age group',label:'age group',fields:[{key:'count',label:'Participants',type:'count',required:true}]},
    {category:'Gender',label:'gender group',fields:[{key:'count',label:'Participants',type:'count',required:true}]},
    {category:'Ethnicity',label:'ethnicity group',fields:[{key:'count',label:'Participants',type:'count',required:true}]},
    {category:'Language',label:'language group',fields:[{key:'count',label:'Participants',type:'count',required:true}]},
    {category:'CFS',label:'CFS group',fields:[{key:'count',label:'Participants',type:'count',required:true}]},
    {category:'Marital status',label:'marital status group',fields:[{key:'count',label:'Participants',type:'count',required:true}]}
  ],
  'health-data': ['SPPB','MMSE','GT','LC'].map(category=>({category,label:category+' average',fields:[
    {key:'average',label:'Average',type:'decimal',required:true}, {key:'sample',label:'Assessments included',type:'count'},
    {key:'unit',label:'Unit',type:'text',required:true}, {key:'reference',label:'Approved reference range',type:'text'},
    {key:'amber',label:'Amber starts at',type:'decimal'}, {key:'green',label:'Green starts at',type:'decimal'},
    {key:'direction',label:'Threshold direction',type:'text'}, {key:'protocol',label:'Approved protocol or threshold source',type:'text'}
  ]})),
  fitness: [{category:'Fitness',label:'fitness measure',fields:[
    {key:'actual',label:'Value',type:'decimal',required:true}, {key:'unit',label:'Unit',type:'text',required:true}
  ]}],
  hart: [{category:'H.ART',label:'H.ART totals',fields:[
    {key:'programmes',label:'Programmes conducted',type:'count'}, {key:'sessions',label:'Sessions conducted',type:'count'},
    {key:'participants',label:'Unique participants',type:'count'}, {key:'attendance',label:'Attendance entries',type:'count'},
    {key:'works',label:'Works completed',type:'count'}
  ]}],
  media: [{category:'Platform',label:'platform results',fields:[
    {key:'posts',label:'Posts',type:'count'}, {key:'reach',label:'Reach',type:'count'},
    {key:'interactions',label:'Interactions',type:'count'}, {key:'growth',label:'Net follower change',type:'decimal'}
  ]}],
  manpower: [
    {category:'Staffing',label:'staffing by role',fields:[
      {key:'onDuty',label:'Staff on duty',type:'count',required:true}, {key:'establishment',label:'Approved establishment',type:'count',required:true},
      {key:'actual',label:'Actual staff',type:'count',required:true}, {key:'vacancies',label:'Vacancies',type:'count',required:true}
    ]},
    {category:'Leave',label:'leave entry',fields:[{key:'role',label:'Role or team',type:'text',required:true}, {key:'count',label:'Staff on leave',type:'count',required:true}]}
  ],
  training: [{category:'Training coverage',label:'training coverage',fields:[
    {key:'trained',label:'Unique staff trained',type:'count',required:true}, {key:'headcount',label:'Eligible staff headcount',type:'count',required:true}
  ]}]
};

export const assessmentNames = {SPPB:'Short Physical Performance Battery (SPPB)', MMSE:'Mini-Mental State Examination (MMSE)'};

/** @param {Record<string,string|boolean>} details */
export function assessmentStatus(details) {
  if (!details.protocol || !details.direction || !details.amber || !details.green) return null;
  const average = Number(details.average);
  const [amber,green] = [Number(details.amber), Number(details.green)];
  const lower = details.direction === 'Lower is better';
  if (lower ? average <= green : average >= green) return 'green';
  if (lower ? average <= amber : average >= amber) return 'amber';
  return 'red';
}
