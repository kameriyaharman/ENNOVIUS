import React, { useState } from 'react';
import { post, put } from '../api';
import { Badge, Btn, Card, Chips, F, Modal, Page, Table, dtt, useApp, useFetch } from '../ui';

const ROLES = [['admin', 'Super Admin'], ['sales', 'Sales Executive'], ['ops', 'Operations Manager'], ['engineer', 'Field Engineer'], ['qa', 'QA Reviewer'], ['accounts', 'Accounts'], ['client', 'Client (Portal)']];

export default function Users() {
  const { user, meta, toast } = useApp();
  const { data, reload } = useFetch('/users');
  const { data: clients } = useFetch(user.role === 'admin' ? '/clients' : null);
  const [role, setRole] = useState(user.role === 'ops' ? 'engineer' : 'All');
  const [edit, setEdit] = useState(null);
  const admin = user.role === 'admin';
  const rows = (data || []).filter((u) => role === 'All' || u.role === role);
  return (
    <Page title={admin ? 'Users & Roles' : 'Engineers'} crumb="Every user gets a different menu and dashboard after login" actions={admin && <button className="btn pri" onClick={() => setEdit({ role: 'engineer', active: true, skills: [] })}>+ Add user</button>}>
      <Chips options={[['All', 'All'], ...ROLES]} value={role} onChange={setRole} />
      <div style={{ height: 10 }} />
      <Card flush><Table rows={data ? rows : null} onRow={(u) => admin && setEdit({ ...u, client: u.client?._id, kit: u.kit?._id, password: '' })} cols={[{ h: 'Name', r: (u) => <b>{u.name}</b> }, { h: 'Role', r: (u) => ROLES.find((r) => r[0] === u.role)?.[1] }, { h: 'Skills / client', r: (u) => (u.role === 'client' ? u.client?.name : (u.skills || []).join(', ')) }, { h: 'Kit', r: (u) => u.kit?.code }, { h: 'Email', k: 'email' }, { h: 'Mobile', k: 'mobile' }, { h: 'Last login', r: (u) => dtt(u.lastLogin) }, { h: 'Status', r: (u) => (u.lockedUntil && new Date(u.lockedUntil) > new Date() ? <Badge tone="bad">Locked</Badge> : <Badge s={u.active ? 'Active' : 'Inactive'} tone={u.active ? 'ok' : ''}>{u.active ? 'Active' : 'Inactive'}</Badge>) },
        { h: '', r: (u) => admin && <span className="row" onClick={(e) => e.stopPropagation()}>{u.lockedUntil && <Btn cls="sm" onClick={async () => { await post(`/users/${u._id}/unlock`); toast('Unlocked'); reload(); }}>Unlock</Btn>}<Btn cls="sm" onClick={async () => { await post(`/users/${u._id}/force-logout`); toast('Logged out from all devices'); }}>Force logout</Btn></span> }]} /></Card>
      {edit && <Modal title={edit._id ? `Edit ${edit.name}` : 'Add user'} onClose={() => setEdit(null)} footer={<Btn cls="pri" onClick={async () => { const b = { ...edit }; if (!b.password) delete b.password; else if (b.password.length < 8) throw new Error('Password must be at least 8 characters'); if (!b._id && !b.password) throw new Error('Set a password'); b._id ? await put(`/users/${b._id}`, b) : await post('/users', b); toast('Saved'); setEdit(null); reload(); }}>Save</Btn>}>
        <div className="form">
          <F label="Name" v={edit.name} set={(v) => setEdit({ ...edit, name: v })} required />
          <F label="Role" type="select" v={edit.role} set={(v) => setEdit({ ...edit, role: v })} options={ROLES} />
          <F label="Email" v={edit.email} set={(v) => setEdit({ ...edit, email: v })} />
          <F label="Mobile" v={edit.mobile} set={(v) => setEdit({ ...edit, mobile: v })} />
          <F label={edit._id ? 'New password (leave blank to keep)' : 'Password (min 8)'} type="password" v={edit.password} set={(v) => setEdit({ ...edit, password: v })} />
          <F label="Active" type="checkbox" v={edit.active} set={(v) => setEdit({ ...edit, active: v })} />
          {edit.role === 'engineer' && <><F label="Skills / qualified for (comma)" v={(edit.skills || []).join(', ')} set={(v) => setEdit({ ...edit, skills: v.split(',').map((x) => x.trim()).filter(Boolean) })} /><F label="Default kit" type="select" v={edit.kit} set={(v) => setEdit({ ...edit, kit: v })} options={(meta?.kits || []).map((k) => [k._id, k.code])} /></>}
          {edit.role === 'client' && <F label="Client company" type="select" v={edit.client} set={(v) => setEdit({ ...edit, client: v })} options={(clients || []).map((c) => [c._id, c.name])} />}
        </div>
        <p className="small muted">Only a qualified engineer can be assigned a test (warning at scheduling). Field engineers use the app only; clients use the portal only.</p>
      </Modal>}
    </Page>
  );
}
