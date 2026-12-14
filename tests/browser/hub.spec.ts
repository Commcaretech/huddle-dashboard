import { expect,test } from '@playwright/test';

test('displays exactly 13 reporting routes and saves a manual conclusion',async({page})=>{
  await page.goto('/');
  const nav=page.getByRole('navigation',{name:'Reporting tabs'});
  await expect(nav.getByRole('link')).toHaveCount(13);
  await expect(page.getByRole('heading',{name:'KPI Performance',exact:true})).toBeVisible();
  await nav.getByRole('link',{name:'Good Practices and Challenges'}).click();
  await page.getByLabel('Centre',{exact:true}).selectOption({label:'SEEN Nanyang'});
  await expect(page.getByRole('heading',{name:'Welcome calls for first-time participants'})).toBeVisible();
  await page.getByRole('button',{name:'Add conclusion'}).click();
  await page.getByLabel('Summary',{exact:true}).fill('Confirm outreach observations at the next review.');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByText('Confirm outreach observations at the next review.')).toBeVisible();
  await page.getByRole('button',{name:'Presentation mode'}).click();
  await expect(page.getByText('1 / 4')).toBeVisible();
  await expect(page.getByRole('button',{name:'Add conclusion'})).toHaveCount(0);
  await page.getByRole('button',{name:'Next reporting tab'}).click();
  await expect(page.getByRole('heading',{name:'Recent Developments',exact:true})).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading',{name:'Logistics',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Exit presentation'}).click();
  await expect(page.getByLabel('Centre',{exact:true})).toHaveValue(/.+/);
});

test('empty presentation shows one message and no blank slides',async({page})=>{
  await page.goto('/kpi-performance');
  await page.getByLabel('Centre',{exact:true}).selectOption({label:'GLOW Nanyang'});
  await page.getByRole('button',{name:'Presentation mode'}).click();
  await expect(page.getByText('No data yet.',{exact:true})).toHaveCount(1);
  await expect(page.getByText('Unavailable',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Next reporting tab'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Previous reporting tab'})).toBeDisabled();
  await expect(page.getByRole('note')).toHaveCount(1);
});

test('staff can filter by area and add, edit and confirm-delete manpower entries',async({page})=>{
  await page.goto('/manpower');
  const filter=page.getByLabel('Centre',{exact:true});
  const dialog=page.getByRole('dialog');
  await filter.selectOption({label:'Nanyang (GLOW NY + SEEN NY)'});
  await page.getByRole('button',{name:'Add staffing by role'}).click();
  const entryCentre=dialog.getByLabel('Centre',{exact:true});
  await expect(entryCentre.getByRole('option',{name:'GLOW Bukit Batok'})).toHaveCount(0);
  await entryCentre.selectOption({label:'GLOW Nanyang'});
  await dialog.getByLabel('Staff role').fill('Programme facilitator');
  await dialog.getByLabel('Staff on duty').fill('2');
  await dialog.getByLabel('Approved establishment').fill('6');
  await dialog.getByLabel('Actual staff').fill('4');
  await dialog.getByLabel('Vacancies').fill('2');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  const record=page.getByRole('article').filter({hasText:'Programme facilitator'});
  await expect(record).toBeVisible();
  await filter.selectOption({label:'Bukit Batok (GLOW BB + SEEN BB)'});
  await expect(record).toHaveCount(0);
  await filter.selectOption({label:'Nanyang (GLOW NY + SEEN NY)'});
  await record.getByRole('button',{name:'Edit',exact:true}).click();
  await expect(dialog.getByLabel('Staff on duty')).toHaveValue('2');
  await dialog.getByLabel('Staff on duty').fill('3');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  await expect(record.getByText('3',{exact:true})).toBeVisible();
  await record.getByRole('button',{name:'Delete',exact:true}).click();
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(record).toBeVisible();
  await record.getByRole('button',{name:'Delete',exact:true}).click();
  await dialog.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(record).toHaveCount(0);
  await page.getByRole('button',{name:'Add leave entry'}).click();
  await dialog.getByLabel('Centre',{exact:true}).selectOption({label:'GLOW Nanyang'});
  await dialog.getByLabel('Leave type or reference').fill('Annual leave');
  await dialog.getByLabel('Role or team').fill('Programme team');
  await dialog.getByLabel('Staff on leave').fill('1');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Annual leave'})).toBeVisible();
});

test('manual KPI and participant figures appear without an adapter and compare both areas in presentation',async({page})=>{
  await page.goto('/kpi-performance');
  const dialog=page.getByRole('dialog');
  for (const [centre,actual] of [['GLOW Bukit Batok','8'],['GLOW Nanyang','0']]) {
    await page.getByRole('button',{name:'Add KPI',exact:true}).click();
    await dialog.getByLabel('Centre',{exact:true}).selectOption({label:centre});
    await dialog.getByLabel('KPI name').fill('Sessions delivered');
    await dialog.getByLabel('Actual',{exact:true}).fill(actual);
    await dialog.getByLabel('Target',{exact:true}).fill('10');
    await dialog.getByLabel('Unit',{exact:true}).fill('sessions');
    await dialog.getByRole('button',{name:'Save',exact:true}).click();
    await expect(dialog).toBeHidden();
  }
  await page.getByRole('button',{name:'Presentation mode'}).click();
  await expect(page.getByRole('heading',{name:'Bukit Batok and Nanyang comparison'})).toBeVisible();
  await expect(page.getByText('80% of target',{exact:true})).toBeVisible();
  await expect(page.getByText('0% of target',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Exit presentation'}).click();
  await page.getByRole('link',{name:'Participant Profiles',exact:true}).click();
  await page.getByRole('button',{name:'Add participant counts'}).click();
  await dialog.getByLabel('Centre',{exact:true}).selectOption({label:'GLOW Nanyang'});
  await dialog.getByLabel('Registered members').fill('14');
  await dialog.getByLabel('Unique active participants').fill('10');
  await dialog.getByLabel('New participants').fill('4');
  await dialog.getByLabel('Returning participants').fill('6');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('article').filter({hasText:'Centre totals'}).getByText('14',{exact:true})).toBeVisible();
});

test('staff can edit and remove a period from the reporting filter',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Workspace settings'}).click();
  await page.getByRole('button',{name:'Periods',exact:true}).click();
  await expect(page.getByText('Current',{exact:true})).toHaveCount(1);
  await page.getByRole('button',{name:'Add period'}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('Period name').fill('Review period for test');
  await dialog.getByLabel('Period type').selectOption('Custom');
  await dialog.getByLabel('Start date').fill('2030-12-01');
  await dialog.getByLabel('End date').fill('2030-12-31');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  const row=page.getByRole('row').filter({hasText:'Review period for test'});
  await row.getByRole('button',{name:'Edit',exact:true}).click();
  await dialog.getByLabel('Period name').fill('Corrected test period');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();
  const filter=page.getByLabel('Reporting period',{exact:true});
  await filter.selectOption({label:'Corrected test period · 1 Dec 2030 – 31 Dec 2030'});
  await page.getByRole('row').filter({hasText:'Corrected test period'}).getByRole('button',{name:'Delete',exact:true}).click();
  await dialog.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(filter.getByRole('option',{name:/Corrected test period/})).toHaveCount(0);
  await expect(filter.getByRole('option',{name:/Current/})).toHaveCount(1);
});

test('mobile sidebar, theme and source registry are reachable',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('link',{name:'Next Three Months'}).click();
  await expect(page.getByRole('heading',{name:'Next Three Months',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Use dark theme'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.getByRole('button',{name:'View data sources'}).click();
  await expect(page.getByRole('heading',{name:'Source registry'})).toBeVisible();
  await expect(page.getByText('Awaiting adapter',{exact:true})).toHaveCount(8);
  await expect(page.getByText('Not configured',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Data coverage'})).toBeVisible();
});

test('a fresh browser opens reports and workspace settings directly',async({page})=>{
  await page.goto('/next-two-weeks');
  await expect(page.getByRole('heading',{name:'Next Two Weeks',exact:true})).toBeVisible();
  await expect(page.getByLabel('Centre',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:/sign in|sign out/i})).toHaveCount(0);
  await page.getByRole('button',{name:'Workspace settings'}).click();
  await expect(page.getByRole('heading',{name:'Centre registry'})).toBeVisible();
});

test('operator unlock enables source controls and shows attributed imported figures',async({page})=>{
  const operatorKey='b'.repeat(64);
  const source={key:'glowbb',name:'GlowBBDashboard',configured:true,status:'Ready for connection test',enabled:true,
    datasets:['Summary'],type:'Read-only API',aliases:[],history:[]};
  await page.route('**/api/admin/sources',async route=>{
    const authorised=route.request().headers()['x-integration-operator-key']===operatorKey;
    await route.fulfill({json:{authorised,sources:[source]}});
  });
  await page.route('**/api/integrations/report/kpi-performance?**',async route=>{
    expect(route.request().headers()['x-integration-operator-key']).toBe(operatorKey);
    await route.fulfill({json:{window:{start:'2026-11-01',end:'2026-11-30'},source:'GlowBBDashboard',centreName:'GLOW Bukit Batok',
      syncedAt:'2026-11-26T02:00:00Z',partial:true,datasets:[{key:'summary',meta:{dataset:'summary',
        period:{from:'2026-11-01',to:'2026-11-30'},metrics:{sessions:{value:6,unit:'sessions',status:'available'}}},
        definitions:[{id:'sessions',displayName:'Recorded sessions',methodology:'Distinct delivered sessions'}],rows:[],truncated:false}]}});
  });
  await page.route('**/api/integrations/report/participant-profiles?**',async route=>{
    const attendance={value:21,unit:'entries',status:'available'};
    await route.fulfill({json:{window:{start:'2026-11-01',end:'2026-11-30'},source:'GlowBBDashboard',centreName:'GLOW Bukit Batok',partial:false,
      syncedAt:'2026-11-26T02:00:00Z',datasets:[{key:'programmes',meta:{dataset:'programmes',period:{from:'2026-11-01',to:'2026-11-30'}},
        definitions:[{id:'attendance',displayName:'Attendance entries',unit:'entries',methodology:'Observed entries'}],
        rows:[{id:'synthetic-programme',name:'Synthetic programme',rank:1,metrics:{attendance}}],truncated:false}]}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'View data sources'}).click();
  await expect(page.getByRole('button',{name:'Test connection'})).toHaveCount(0);
  await page.getByLabel('Integration operator key').fill(operatorKey);
  await page.getByRole('button',{name:'Unlock integrations'}).click();
  await expect(page.getByRole('button',{name:'Test connection'})).toBeVisible();
  await page.getByRole('link',{name:'KPI Performance'}).click();
  await expect(page.getByRole('heading',{name:'GLOW Bukit Batok'})).toBeVisible();
  await expect(page.getByText(/GLOW Bukit Batok only/)).toBeVisible();
  await page.getByText('Detail tables',{exact:true}).click();
  await page.getByText('Period performance',{exact:true}).click();
  await expect(page.getByRole('row').filter({hasText:'Distinct delivered sessions'}).getByRole('cell',{name:'6 sessions',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Participant Profiles'}).click();
  await expect(page.getByRole('heading',{name:'Programme outcome'})).toBeVisible();
  await expect(page.getByText('Synthetic programme',{exact:true})).toBeVisible();
  await page.getByText('Detail tables',{exact:true}).click();
  await page.getByText('Programme rankings',{exact:true}).click();
  await expect(page.getByText('1. Synthetic programme')).toBeVisible();
  await page.getByRole('button',{name:'Show chart'}).click();
  await expect(page.getByRole('meter',{name:'Synthetic programme Attendance entries'})).toBeVisible();
  await page.getByRole('button',{name:'Show table'}).click();
  await expect(page.getByRole('cell',{name:'21 entries',exact:true})).toBeVisible();
});

test('staff can upload KPI figures by CSV and see them as number cards',async({page})=>{
  await page.goto('/kpi-performance');
  await page.getByLabel('Reporting period',{exact:true}).selectOption({label:'2026 Financial Year · 1 Apr 2026 – 31 Mar 2027'});
  await page.getByText('Import or manage figures',{exact:true}).click();
  await expect(page.getByRole('heading',{name:'Import figures (CSV)'})).toBeVisible();
  await expect(page.getByText('1,267 programmes',{exact:true})).toBeVisible();
  await expect(page.getByText('957 programmes',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Load verified sample figures'}).click();
  await expect(page.getByRole('button',{name:'Import 8 figures'})).toBeVisible();
  await expect(page.getByText('Update',{exact:true}).first()).toBeVisible();
  await page.getByRole('button',{name:'Import 8 figures'}).click();
  await expect(page.getByText('Imported 0 new and 8 updated figures.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Download template'})).toBeVisible();
});
