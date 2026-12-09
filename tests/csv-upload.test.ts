import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_ROWS, parseCsv, resolveCentre, sampleCsv, templateCsv, uploadColumns, validateUpload } from '../shared/csv-upload.js';

const centres = [
  { id: 'bb-glow', code: 'GLOW_BB', name: 'GLOW Bukit Batok' },
  { id: 'bb-seen', code: 'SEEN_BB', name: 'SEEN Bukit Batok' },
  { id: 'ny-glow', code: 'GLOW_NY', name: 'GLOW Nanyang' },
  { id: 'ny-seen', code: 'SEEN_NY', name: 'SEEN Nanyang' }
];

describe('CSV parsing', () => {
  it('handles quoted fields, embedded commas and CRLF', () => {
    const grid = parseCsv('centre_code,category,title,actual,target,unit\r\n"GLOW_BB",KPI,"Sessions, delivered",8,10,sessions\r\n');
    expect(grid).toEqual([
      ['centre_code', 'category', 'title', 'actual', 'target', 'unit'],
      ['GLOW_BB', 'KPI', 'Sessions, delivered', '8', '10', 'sessions']
    ]);
  });
  it('rejects an unclosed quote', () => {
    expect(() => parseCsv('a,b\n"unclosed,x')).toThrow('unclosed quote');
  });
});

describe('templates and samples', () => {
  it('gives KPI a template with an optional target column', () => {
    expect(uploadColumns('kpi-performance')).toEqual(['centre_code', 'category', 'title', 'actual', 'target', 'unit']);
    expect(templateCsv('kpi-performance')).toBe('centre_code,category,title,actual,target,unit\n');
  });
  it('validates the verified ESGHub sample for KPI, participants and fitness', () => {
    for (const tab of ['kpi-performance', 'participant-profiles', 'fitness']) {
      const { rows, errors } = validateUpload(tab, parseCsv(sampleCsv(tab)), centres);
      expect(errors).toEqual([]);
      expect(rows).toHaveLength(tab === 'kpi-performance' ? 8 : tab === 'participant-profiles' ? 2 : 4);
      expect(rows.every(row => row._action === 'create')).toBe(true);
    }
    const kpi = validateUpload('kpi-performance', parseCsv(sampleCsv('kpi-performance')), centres).rows;
    expect(kpi.find(row => row.title.includes('Bukit Batok')).details.actual).toBe('1267');
    expect(kpi.find(row => row.title.includes('Nanyang') && row.title.includes('Unique')).details.actual).toBe('1983');
    // Targets are optional and blank in the sample: no target was invented.
    expect(kpi.every(row => row.details.target === undefined)).toBe(true);
  });
  it('has no sample where there is no verified source', () => {
    expect(sampleCsv('health-data')).toBe('');
    expect(sampleCsv('manpower')).toBe('');
    expect(sampleCsv('media')).toBe('');
  });
});

describe('validation', () => {
  it('matches centre codes and names ignoring case, spaces and underscores', () => {
    expect(resolveCentre('glowbb', centres)?.id).toBe('bb-glow');
    expect(resolveCentre('GLOW NY', centres)?.id).toBe('ny-glow');
    expect(resolveCentre('seen nanyang', centres)?.id).toBe('ny-seen');
    expect(resolveCentre('nowhere', centres)).toBeUndefined();
  });
  it('flags an unknown centre, a bad number and a duplicate row', () => {
    const text = 'centre_code,category,title,actual,target,unit\n'
      + 'NOWHERE,KPI,Sessions,8,10,sessions\n'
      + 'GLOW_BB,KPI,Broken KPI,not-a-number,10,sessions\n'
      + 'GLOW_BB,KPI,Sessions,9,10,sessions\n'
      + 'GLOW_BB,KPI,Sessions,9,10,sessions\n';
    const { rows, errors } = validateUpload('kpi-performance', parseCsv(text), centres);
    expect(rows).toHaveLength(4);
    expect(errors.map(error => error.message)).toEqual([
      'Unknown centre "NOWHERE". Use a centre code from the workspace.',
      'Actual must be a number with up to four decimal places.',
      'This row duplicates an earlier row in the file. Edit the existing row instead.'
    ]);
  });
  it('flags an unknown column and a missing centre_code column', () => {
    expect(validateUpload('kpi-performance', parseCsv('centre_code,category,title,actual,typo\nGLOW_BB,KPI,X,1,2\n'), centres).errors)
      .toEqual([{ row: 1, message: 'Unknown column: typo. Use the template columns.' }]);
    expect(validateUpload('kpi-performance', parseCsv('category,title,actual\nKPI,X,1\n'), centres).errors)
      .toEqual([{ row: 1, message: 'The centre_code column is required.' }]);
  });
  it('rejects a KPI row with neither actual nor target, and a file over the row limit', () => {
    const { errors } = validateUpload('kpi-performance',
      parseCsv('centre_code,category,title,actual,target,unit\nGLOW_BB,KPI,Sessions,,,sessions\n'), centres);
    expect(errors).toEqual([{ row: 2, message: 'Enter an actual value or a target.' }]);
    const big = parseCsv(['centre_code,category,title,actual,target,unit',
      ...Array.from({ length: MAX_UPLOAD_ROWS + 1 }, (_, i) => `GLOW_BB,KPI,KPI ${i},1,,units`)].join('\n'));
    expect(validateUpload('kpi-performance', big, centres).errors)
      .toEqual([{ row: 0, message: `Upload at most ${MAX_UPLOAD_ROWS} rows at a time.` }]);
  });
  it('marks a re-uploaded KPI as an update and a new KPI as a create', () => {
    const existing = [{ id: 'row-1', centreId: 'bb-glow', category: 'KPI', title: 'Sessions delivered' }];
    const text = 'centre_code,category,title,actual,target,unit\n'
      + 'GLOW_BB,KPI,Sessions delivered,9,10,sessions\n'
      + 'GLOW_BB,KPI,New KPI,1,,sessions\n';
    const { rows, errors } = validateUpload('kpi-performance', parseCsv(text), centres, existing);
    expect(errors).toEqual([]);
    expect(rows[0]._action).toBe('update');
    expect(rows[0]._existingId).toBe('row-1');
    expect(rows[1]._action).toBe('create');
  });
  it('excludes Leave from manpower uploads', () => {
    const { rows, errors } = validateUpload('manpower',
      parseCsv('centre_code,category,title,onDuty,establishment,actual,vacancies\nGLOW_NY,Leave,Annual leave,1,,,,\n'), centres);
    expect(rows[0]._errors).toContain('Unknown category "Leave" for this tab.');
    expect(errors.length).toBeGreaterThan(0);
  });
});
