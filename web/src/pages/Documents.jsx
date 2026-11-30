import React, { useState } from 'react';
import { post, put } from '../api';
import { Btn, Card, Chips, DueBadge, F, Modal, Page, Table, dt, useApp, useFetch } from '../ui';

const CATS = ['SOP', 'Report format', 'Master instrument cert', 'Company doc', 'Training', 'NABL'];

export default function Documents() {
  const { can, toast } = useApp();
  const { data, reload } = useFetch('/documents');
  const [cat, setCat] = useState('All');
  const [edit, setEdit] = useState(null);
  const rows = (data || []).filter((d) => cat === 'All' || d.category === cat);
  const cnt = (c) => (data || []).filter((d) => d.category === c).length;
  return (
    <Page title="Documents / SOP library" crumb="SOPs with version, effective & review date — review-due reminders" actions={can('documents', true) && <button className="btn pri" onClick={() => setEdit({ category: 'SOP', owner: 'QA' })}>+ Document</button>}>
      <Chips options={['All', ...CATS].map((c) => [c, c === 'All' ? 'All' : `${c} (${cnt(c)})`])} value={cat} onChange={setCat} />
      <div style={{ height: 10 }} />
      <Card flush><Table rows={data ? rows : null} onRow={(d) => can('documents', true) && setEdit(d)} cols={[{ h: 'Doc no.', r: (d) => <b>{d.docNo}</b> }, { h: 'Title', k: 'title' }, { h: 'Category', k: 'category' }, { h: 'Ver.', k: 'version' }, { h: 'Effective', r: (d) => dt(d.effective) }, { h: 'Review due', r: (d) => dt(d.reviewDue) }, { h: '', r: (d) => <DueBadge date={d.reviewDue} /> }, { h: 'Owner', k: 'owner' }, { h: 'File', r: (d) => (d.file ? <a href={d.file} download={`${d.docNo}`} onClick={(e) => e.stopPropagation()}>⬇</a> : '—') }]} /></Card>
      {edit && <Modal title={edit._id ? edit.docNo : 'New document'} onClose={() => setEdit(null)} footer={<Btn cls="pri" onClick={async () => { edit._id ? await put(`/documents/${edit._id}`, edit) : await post('/documents', edit); toast('Saved'); setEdit(null); reload(); }}>Save</Btn>}>
        <div className="form">{[['docNo', 'Doc no.'], ['title', 'Title'], ['version', 'Version'], ['owner', 'Owner']].map(([k, l]) => <F key={k} label={l} v={edit[k]} set={(v) => setEdit({ ...edit, [k]: v })} />)}
          <F label="Category" type="select" v={edit.category} set={(v) => setEdit({ ...edit, category: v })} options={CATS} /><F label="Effective" type="date" v={edit.effective} set={(v) => setEdit({ ...edit, effective: v })} /><F label="Review due" type="date" v={edit.reviewDue} set={(v) => setEdit({ ...edit, reviewDue: v })} />
          <label className="f"><span>File (PDF/Word, max ~10 MB)</span><input type="file" onChange={(e) => { const fr = new FileReader(); fr.onload = () => setEdit({ ...edit, file: fr.result }); fr.readAsDataURL(e.target.files[0]); }} /></label></div>
      </Modal>}
    </Page>
  );
}
