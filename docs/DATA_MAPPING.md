# Data mapping

Map each source alias exactly to one configured centre. Quarantine unknown aliases for review. Retain original external identifiers and version the adapter when changing a metric's definition.

| Concept | Mapping rule |
| --- | --- |
| Registered or active people | Use an approved cross-centre distinct total or a verified cross-centre identifier. Treat an aggregate centre count as centre-specific. |
| Attendance | Count attendance entries separately from unique people. Define repeat participation and the eligibility denominator. |
| Programmes | Separate programme series and dated occurrences. Preserve scheduled, completed and cancelled status independently. |
| Assessments | Keep assessment counts, people assessed, and matched longitudinal cohorts separate. Confirm definitions and score direction with the data owner. |
| Media | Keep reach scoped to each platform unless the source supplies a deduplicated cross-platform measure. Store engagement numerator and denominator. |
| Missing data | A reported zero is numeric zero. A missing or unavailable observation lacks an accepted value. Keep unit and methodology visible. |

For the upcoming Excel/CSV workflow, require preview, duplicate review, selected worksheet, explicit mapping and confirmation. Keep the legacy files as source records. Existing `server/validation.js` and its tests describe the old template rules, which are distinct from the normalised contract.

## CSV upload for staff-entered figures

On any tab with staff-entered figures (KPI Performance, Participant Profiles,
Health Data, Fitness, H.ART, Media, Manpower, Training), use **Upload figures
(CSV)** below the Add buttons. The file has one row per figure:

| Column | Meaning |
| --- | --- |
| `centre_code` | Centre code or name. Matching ignores case, spaces and underscores, so `GLOW_BB`, `GLOWBB` and “GLOW Bukit Batok” are the same centre. |
| `category` | The measure group, for example `KPI`, `Centre totals`, `Age group`, `Fitness`, `SPPB`, `Staffing`. Leave blank only when the tab has a single group. |
| `title` | Measure name. For KPI and Fitness this is the figure's name; for age/gender groups it is the band or category. |
| Other columns | The group's fields from `shared/manual-reporting.js`, for example `actual`, `target`, `unit` for KPI, or `registered`, `unique`, `attendance`, `repeat`, `new`, `returning` for participant totals. |

Rules: blank cells mean no value was supplied and are never stored as zero;
`target` is optional and stays blank when no target exists; at most 200 rows
per file. The preview marks each row **New** or **Update**: re-uploading a
figure with the same centre, category and measure name updates the existing
record instead of duplicating it. Leave entries are not uploaded (they need
start and end dates) — add them with the form. Area totals must say so in
the title, for example “Programmes (Bukit Batok area total)”, because they
are filed under one centre in that area. A verified sample is available from
the **Load verified sample figures** button on KPI Performance, Participant
Profiles and Fitness (ESGHub FY2026 to 7 Dec 2026; `docs/sample-kpi-upload.csv`).
