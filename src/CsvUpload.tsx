import { useRef, useState } from 'react';
import { MAX_UPLOAD_ROWS, parseCsv, sampleCsv, templateCsv, uploadColumns, uploadEntryBody, validateUpload } from '../shared/csv-upload.js';
import { api, type Centre, type Entry, type Period } from './api';
import { Failure } from './ui';

type ValidatedRow = {
  rowNumber: number; centreId?: string; centreName?: string; category: string;
  title: string; details: Record<string, string>;
  _action: 'create' | 'update'; _existingId?: string; _errors: string[];
};
type ValidatedUpload = { rows: ValidatedRow[]; errors: { row: number; message: string }[] };

function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * CSV upload for staff-entered figures on this tab. No new server endpoint:
 * new rows are posted to the existing POST /entries and matching rows are
 * updated with PATCH /entries/:id, so server validation, permissions and
 * audit logging all apply exactly as they do for the manual form.
 */
export function CsvUpload({ tab, period, centres, existing, refresh }: {
  tab: string; period: Period; centres: Centre[]; existing: Entry[]; refresh: (message: string) => void;
}) {
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ValidatedRow[] | null>(null);
  const [errors, setErrors] = useState<{ row: number; message: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState('');
  const [failure, setFailure] = useState<unknown>();
  const inputRef = useRef<HTMLInputElement>(null);
  const sample = sampleCsv(tab);
  const columns = uploadColumns(tab);

  function loadText(text: string, name: string) {
    setResult('');
    setFailure(undefined);
    try {
      const validated = validateUpload(tab, parseCsv(text), centres, existing) as unknown as ValidatedUpload;
      setRows(validated.rows);
      setErrors(validated.errors);
      setFileName(name);
    } catch (error) {
      setRows(null);
      setErrors([]);
      setFailure(error);
    }
  }
  function loadFile(file: File) {
    void file.text().then(text => loadText(text, file.name));
  }
  const validRows = (rows ?? []).filter(row => !row._errors.length);
  const invalidCount = (rows ?? []).length - validRows.length;

  async function save() {
    if (!validRows.length || saving) return;
    setSaving(true);
    setFailure(undefined);
    let created = 0;
    let updated = 0;
    const failed: string[] = [];
    for (const row of validRows) {
      const match = row._existingId ? existing.find(item => item.id === row._existingId) : undefined;
      const body = uploadEntryBody(tab, row, period.id, match?.date ?? period.end, match?.dueDate ?? null);
      try {
        if (row._action === 'update' && row._existingId) {
          await api('/entries/' + row._existingId, 'PATCH', body);
          updated += 1;
        } else {
          await api('/entries', 'POST', body);
          created += 1;
        }
      } catch (error) {
        failed.push(`Row ${row.rowNumber} (${row.title}): ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    setSaving(false);
    if (failed.length) {
      setFailure(new Error(failed.join(' ')));
      setResult(`${created} created, ${updated} updated, ${failed.length} failed. Fix the failed rows and upload again.`);
    } else {
      setResult(`Saved ${created} new and ${updated} updated figures.`);
      setRows(null);
      setFileName('');
      if (inputRef.current) inputRef.current.value = '';
    }
    refresh(`CSV upload: ${created} created, ${updated} updated${failed.length ? `, ${failed.length} failed` : ''}`);
  }

  return (
    <div className="upload-panel">
      <div className="panel-heading upload-heading">
        <div><h2>Upload figures (CSV)</h2>
          <p>Upload up to {MAX_UPLOAD_ROWS} rows for this reporting period. Blank cells mean no value was supplied — they are never stored as zero. Re-uploading a figure updates it instead of duplicating it. Targets are optional; leave them blank when no target exists.</p></div>
      </div>
      <div className="entry-buttons upload-actions">
        <button type="button" onClick={() => download(`${tab}-template.csv`, templateCsv(tab))}>Download template</button>
        {sample && <button type="button" onClick={() => loadText(sample, 'verified-sample.csv')}>Load verified sample figures</button>}
        <label className="upload-file-label">Choose CSV file
          <input ref={inputRef} type="file" accept=".csv,text/csv" onChange={event => {
            const file = event.target.files?.[0];
            if (file) loadFile(file);
          }} />
        </label>
      </div>
      <p className="muted">Columns: {columns.join(', ')}. Centre codes match by code or name, ignoring case, spaces and underscores (for example GLOW_BB, GLOWBB and “GLOW Bukit Batok” are the same centre).{tab === 'manpower' && ' Leave entries need start and end dates, so add them with the form, not by CSV.'}</p>
      {fileName && <p><strong>File:</strong> {fileName} · {rows?.length ?? 0} rows · {validRows.length} ready to save{invalidCount ? ` · ${invalidCount} with problems` : ''}</p>}
      {errors.length > 0 && <div className="failure" role="alert"><ul>{errors.map((error, index) => <li key={index}>Row {error.row}: {error.message}</li>)}</ul></div>}
      {rows && rows.length > 0 && (
        <div className="table-wrap upload-preview"><table>
          <thead><tr><th>Row</th><th>Centre</th><th>Category</th><th>Measure</th><th>Values</th><th>Action</th><th>Problems</th></tr></thead>
          <tbody>{rows.map(row => (
            <tr key={row.rowNumber}>
              <td>{row.rowNumber}</td><td>{row.centreName ?? '—'}</td><td>{row.category}</td><td>{row.title}</td>
              <td>{Object.entries(row.details).map(([key, item]) => `${key}: ${item}`).join(', ') || '—'}</td>
              <td>{row._errors.length ? 'Skipped' : row._action === 'update' ? 'Update' : 'New'}</td>
              <td>{row._errors.join(' ') || '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <Failure error={failure} />
      {result && <p role="status">{result}</p>}
      <div className="entry-buttons">
        <button type="button" className="primary" disabled={!validRows.length || saving} onClick={() => void save()}>
          {saving ? 'Saving…' : `Save ${validRows.length} figure${validRows.length === 1 ? '' : 's'}`}
        </button>
        {rows && <button type="button" onClick={() => { setRows(null); setErrors([]); setFileName(''); setResult(''); if (inputRef.current) inputRef.current.value = ''; }}>Clear preview</button>}
      </div>
    </div>
  );
}
