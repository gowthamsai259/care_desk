import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Activity, Check, CircleUserRound, LoaderCircle, Pencil, Plus, Search, Stethoscope, Trash2, UsersRound, X } from 'lucide-react';
import './DoctorDirectory.css';

type Department = { id: string; name: string; description: string; active: boolean };
type Doctor = { id: string; department_id: string; full_name: string; specialty: string; email: string | null; bio: string; active: boolean };
type DirectoryData = { departments: Department[]; doctors: Doctor[] };
type Editor = { kind: 'department' | 'doctor'; id?: string } | null;
const blankDepartment = { name: '', description: '', active: true };
const blankDoctor = { departmentId: '', fullName: '', specialty: '', email: '', bio: '', active: true };

export default function DoctorDirectory({ apiBaseUrl, sessionToken }: { apiBaseUrl: string; sessionToken: string }) {
  const [data, setData] = useState<DirectoryData>({ departments: [], doctors: [] });
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<Editor>(null);
  const [departmentForm, setDepartmentForm] = useState(blankDepartment);
  const [doctorForm, setDoctorForm] = useState(blankDoctor);
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(Array.isArray(payload.message) ? payload.message.join(' ') : payload.message ?? 'Directory request failed.');
    return payload as T;
  }
  async function load() {
    setLoading(true); setError('');
    try { setData(await request<DirectoryData>('/admin/directory')); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the clinician directory.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [sessionToken]);

  const shownDoctors = useMemo(() => {
    const query = search.trim().toLowerCase();
    return data.doctors.filter((doctor) => (selectedDepartment === 'all' || doctor.department_id === selectedDepartment)
      && (!query || `${doctor.full_name} ${doctor.specialty} ${doctor.email ?? ''}`.toLowerCase().includes(query)));
  }, [data, selectedDepartment, search]);
  const departmentFor = (id: string) => data.departments.find((department) => department.id === id)?.name ?? 'Department unavailable';

  function openDepartment(department?: Department) {
    setDepartmentForm(department ? { name: department.name, description: department.description, active: department.active } : blankDepartment);
    setEditor({ kind: 'department', id: department?.id }); setError(''); setNotice('');
  }
  function openDoctor(doctor?: Doctor) {
    setDoctorForm(doctor ? { departmentId: doctor.department_id, fullName: doctor.full_name, specialty: doctor.specialty, email: doctor.email ?? '', bio: doctor.bio, active: doctor.active } : { ...blankDoctor, departmentId: selectedDepartment === 'all' ? data.departments[0]?.id ?? '' : selectedDepartment });
    setEditor({ kind: 'doctor', id: doctor?.id }); setError(''); setNotice('');
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!editor) return;
    setBusy('save'); setError('');
    try {
      const path = editor.kind === 'department' ? 'departments' : 'doctors';
      const body = editor.kind === 'department' ? departmentForm : doctorForm;
      await request(`/admin/directory/${path}${editor.id ? `/${editor.id}` : ''}`, { method: editor.id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      setNotice(editor.kind === 'department' ? 'Department saved.' : 'Doctor profile saved.'); setEditor(null); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the directory item.'); }
    finally { setBusy(''); }
  }
  async function removeDepartment(department: Department) {
    if (!window.confirm(`Delete ${department.name}? Doctors must be moved or removed first.`)) return;
    setBusy(`department-${department.id}`);
    try { await request(`/admin/directory/departments/${department.id}`, { method: 'DELETE' }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete department.'); }
    finally { setBusy(''); }
  }
  async function removeDoctor(doctor: Doctor) {
    if (!window.confirm(`Remove Dr. ${doctor.full_name} from the directory?`)) return;
    setBusy(`doctor-${doctor.id}`);
    try { await request(`/admin/directory/doctors/${doctor.id}`, { method: 'DELETE' }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete doctor.'); }
    finally { setBusy(''); }
  }

  return <section className="doctor-directory">
    <header className="directory-heading"><div><span className="eyebrow">CARE DIRECTORY</span><h1>Departments &amp; doctors</h1><p>Organize specialties and doctor profiles to help patients find the right clinician.</p></div><div className="directory-actions"><button className="model-secondary-button" onClick={() => openDepartment()}><Plus size={15} /> Add department</button><button className="model-primary-button" onClick={() => openDoctor()} disabled={!data.departments.length}><Plus size={15} /> Add doctor</button></div></header>
    {error && !editor && <div className="directory-alert" role="alert">{error}<button onClick={() => void load()}>Retry</button></div>}
    {notice && <div className="directory-notice" role="status"><Check size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><X size={14} /></button></div>}
    <div className="directory-metrics"><div><span className="directory-metric-icon green"><UsersRound size={17} /></span><small>DEPARTMENTS</small><strong>{data.departments.length}</strong></div><div><span className="directory-metric-icon blue"><Stethoscope size={17} /></span><small>DOCTORS</small><strong>{data.doctors.length}</strong></div></div>
    <div className="directory-workspace">
      <aside className="department-panel panel"><div className="directory-section-title"><div><span className="eyebrow">SPECIALTIES</span><h2>Departments</h2></div><button className="directory-icon-button" onClick={() => openDepartment()} aria-label="Add department"><Plus size={16} /></button></div><button className={`department-filter ${selectedDepartment === 'all' ? 'active' : ''}`} onClick={() => setSelectedDepartment('all')}><span className="department-symbol"><Activity size={15} /></span><span>All doctors</span><b>{data.doctors.length}</b></button>{data.departments.map((department) => <div className={`department-item ${selectedDepartment === department.id ? 'selected' : ''}`} key={department.id}><button className="department-filter" onClick={() => setSelectedDepartment(department.id)}><span className="department-symbol"><Stethoscope size={15} /></span><span>{department.name}</span><b>{data.doctors.filter((doctor) => doctor.department_id === department.id).length}</b></button><div className="department-actions"><button onClick={() => openDepartment(department)} aria-label={`Edit ${department.name}`}><Pencil size={13} /></button><button disabled={busy === `department-${department.id}`} onClick={() => void removeDepartment(department)} aria-label={`Delete ${department.name}`}><Trash2 size={13} /></button></div></div>)}{!loading && data.departments.length === 0 && <div className="directory-empty-small">Add a department to start building your directory.</div>}</aside>
      <section className="doctor-panel panel"><div className="doctor-list-heading"><div><span className="eyebrow">CLINICIAN DIRECTORY</span><h2>{selectedDepartment === 'all' ? 'All doctors' : departmentFor(selectedDepartment)}</h2><p>{shownDoctors.length} clinician{shownDoctors.length === 1 ? '' : 's'} listed</p></div><label className="doctor-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search doctors" aria-label="Search doctors" /></label></div>{loading ? <div className="directory-loading"><LoaderCircle className="spin" size={20} /> Loading directory…</div> : shownDoctors.length ? <div className="doctor-table-wrap"><table className="doctor-table"><thead><tr><th>DOCTOR</th><th>DEPARTMENT</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{shownDoctors.map((doctor) => <tr key={doctor.id}><td><div className="doctor-person"><span className="doctor-avatar"><CircleUserRound size={18} /></span><div><strong>Dr. {doctor.full_name}</strong><small>{doctor.specialty}{doctor.email ? ` · ${doctor.email}` : ''}</small></div></div></td><td>{departmentFor(doctor.department_id)}</td><td><span className={`doctor-active-pill ${doctor.active ? 'active' : ''}`}><i />{doctor.active ? 'Active' : 'Inactive'}</span></td><td><div className="doctor-row-actions"><button onClick={() => openDoctor(doctor)} aria-label={`Edit Dr. ${doctor.full_name}`}><Pencil size={14} /></button><button disabled={busy === `doctor-${doctor.id}`} onClick={() => void removeDoctor(doctor)} aria-label={`Delete Dr. ${doctor.full_name}`}><Trash2 size={14} /></button></div></td></tr>)}</tbody></table></div> : <div className="directory-empty"><span><Stethoscope size={22} /></span><h3>{data.doctors.length ? 'No matching doctors' : 'Your directory is ready to build'}</h3><p>{data.departments.length ? 'Add doctors and their specialties to each department.' : 'Create departments first, then add the doctors in each specialty.'}</p>{data.departments.length > 0 && <button className="model-primary-button" onClick={() => openDoctor()}><Plus size={15} /> Add a doctor</button>}</div>}</section>
    </div>
    {editor && <div className="model-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditor(null); }}><section className="model-drawer directory-editor" role="dialog" aria-modal="true" aria-labelledby="directory-editor-title"><header><div><span className="eyebrow">CARE DIRECTORY</span><h2 id="directory-editor-title">{editor.id ? 'Edit' : 'Add'} {editor.kind === 'department' ? 'department' : 'doctor'}</h2></div><button className="model-icon-button" onClick={() => setEditor(null)} aria-label="Close"><X size={18} /></button></header><form onSubmit={save}>{editor.kind === 'department' ? <><label className="model-field-label" htmlFor="department-name">Department name</label><input id="department-name" required minLength={2} maxLength={100} value={departmentForm.name} onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })} placeholder="e.g. Cardiology" /><label className="model-field-label" htmlFor="department-description">Description</label><textarea id="department-description" maxLength={1000} value={departmentForm.description} onChange={(event) => setDepartmentForm({ ...departmentForm, description: event.target.value })} placeholder="What care does this department provide?" /></> : <><label className="model-field-label" htmlFor="doctor-name">Doctor name</label><input id="doctor-name" required minLength={2} maxLength={120} value={doctorForm.fullName} onChange={(event) => setDoctorForm({ ...doctorForm, fullName: event.target.value })} placeholder="e.g. Asha Rao" /><label className="model-field-label" htmlFor="doctor-department">Department</label><select id="doctor-department" required value={doctorForm.departmentId} onChange={(event) => setDoctorForm({ ...doctorForm, departmentId: event.target.value })}>{data.departments.map((department) => <option value={department.id} key={department.id}>{department.name}</option>)}</select><label className="model-field-label" htmlFor="doctor-specialty">Specialty</label><input id="doctor-specialty" required minLength={2} maxLength={120} value={doctorForm.specialty} onChange={(event) => setDoctorForm({ ...doctorForm, specialty: event.target.value })} placeholder="e.g. Interventional cardiology" /><label className="model-field-label" htmlFor="doctor-email">Email (optional)</label><input id="doctor-email" type="email" value={doctorForm.email} onChange={(event) => setDoctorForm({ ...doctorForm, email: event.target.value })} placeholder="doctor@clinic.com" /><label className="model-field-label" htmlFor="doctor-bio">Notes</label><textarea id="doctor-bio" maxLength={2000} value={doctorForm.bio} onChange={(event) => setDoctorForm({ ...doctorForm, bio: event.target.value })} placeholder="Optional clinician profile notes" /></>}{error && <p className="model-inline-error" role="alert">{error}</p>}<footer><button type="button" className="model-secondary-button" onClick={() => setEditor(null)}>Cancel</button><button type="submit" className="model-primary-button" disabled={busy === 'save'}>{busy === 'save' ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Save</button></footer></form></section></div>}
  </section>;
}
