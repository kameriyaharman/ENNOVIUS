const mongoose = require('mongoose');
const { Schema } = mongoose;
const Mixed = Schema.Types.Mixed;
const Id = Schema.Types.ObjectId;

const opts = { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } };

// ---------- Users ----------
const UserSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, lowercase: true, trim: true, index: true },
  mobile: { type: String, index: true },
  password: { type: String, select: false },
  role: { type: String, enum: ['admin', 'sales', 'ops', 'engineer', 'qa', 'accounts', 'client'], required: true },
  skills: [String],               // services an engineer is qualified for
  kit: { type: Id, ref: 'Kit' },
  client: { type: Id, ref: 'Client' },      // for client portal users
  sites: [String],                           // allowed site names for portal users (empty = all)
  active: { type: Boolean, default: true },
  failedLogins: { type: Number, default: 0 },
  lockedUntil: Date,
  tokenVersion: { type: Number, default: 0 }, // bump = force logout everywhere
  lastLogin: Date,
  otp: { type: { code: String, expires: Date }, select: false },
}, opts);

// ---------- Leads ----------
const TimelineSchema = new Schema({
  at: { type: Date, default: Date.now },
  type: { type: String, default: 'note' }, // call, whatsapp, email, visit, note, system
  text: String,
  by: String,
}, { _id: true });

const LeadSchema = new Schema({
  code: { type: String, index: true },
  company: { type: String, required: true },
  contact: String,
  mobile: { type: String, index: true },
  email: String,
  city: String,
  gstin: String,
  services: [String],
  source: { type: String, default: 'Call' }, // Meta ads, IndiaMART, Website, Call, Referral, Due alert
  assignedTo: { type: Id, ref: 'User' },
  nextFollowUp: Date,
  expectedValue: Number,
  currency: { type: String, default: 'INR' },
  otherService: String,                              // when "Other" is ticked in Service needed
  materialSupply: { required: Boolean, details: String }, // material to be supplied (filters, gauges…)
  otherServices: String,
  stage: { type: String, enum: ['New', 'Contacted', 'Survey', 'Quoted', 'Won', 'Lost'], default: 'New' },
  lostReason: String,
  notes: String,
  client: { type: Id, ref: 'Client' },
  renewalOf: { type: Mixed },             // {client, site, service, certificates[]}
  timeline: [TimelineSchema],
}, opts);

// ---------- Clients ----------
const ContactSchema = new Schema({ name: String, role: String, mobile: String, email: String, gets: [String] });
const AreaSchema = new Schema({ name: String, block: String, isoClass: String, area: Number, height: Number });
const SiteSchema = new Schema({ name: String, address: String, state: String, areas: [AreaSchema] });

const ClientSchema = new Schema({
  code: String,
  name: { type: String, required: true },
  gstin: String,
  pan: String,
  category: String,
  state: { type: String, default: 'Maharashtra' },
  billingName: String,
  billingAddress: String,
  creditDays: { type: Number, default: 30 },
  tdsPercent: { type: Number, default: 2 },
  validity: [{ _id: false, service: String, months: Number }], // per-client report validity, e.g. HVAC Validation 6 months
  salesOwner: { type: Id, ref: 'User' },
  sites: [SiteSchema],
  contacts: [ContactSchema],
  rateCard: [{ service: String, description: String, unit: String, rate: Number }], // client-specific rates
  holdCertsUntilPaid: { type: Boolean, default: false },
  since: Date,
}, opts);

// ---------- Site survey ----------
const SurveySchema = new Schema({
  lead: { type: Id, ref: 'Lead' },
  client: { type: Id, ref: 'Client' },
  siteName: String,
  date: Date,
  surveyedBy: [String],
  rooms: [{ name: String, isoClass: String, area: Number, height: Number, volume: Number, hepa: Number, tests: [String] }],
  equipment: [{ type: { type: String }, qty: Number, tests: [String] }],
  instruments: [{ type: { type: String }, qty: Number }],
  airPoints: Number,
  photos: [String],
  status: { type: String, default: 'Draft' },
}, opts);

// ---------- Quotation ----------
const QItemSchema = new Schema({
  service: String, description: String, qty: Number, unit: String, rate: Number, disc: { type: Number, default: 0 },
  templates: [String],
});
const QuotationSchema = new Schema({
  number: { type: String, index: true },
  revision: { type: Number, default: 0 },
  revisions: [Mixed], // snapshots of earlier versions
  date: { type: Date, default: Date.now },
  validTill: Date,
  client: { type: Id, ref: 'Client' },
  lead: { type: Id, ref: 'Lead' },
  survey: { type: Id, ref: 'Survey' },
  amc: { type: Id, ref: 'AMC' },
  createdFromRenewal: Boolean,
  site: String,
  kindAttn: String,
  items: [QItemSchema],
  travel: { type: Number, default: 0 },
  currency: { type: String, default: 'INR' },
  noGst: Boolean,
  terms: [String],
  subTotal: Number, taxable: Number, cgst: Number, sgst: Number, igst: Number, total: Number,
  maxDisc: Number,
  status: { type: String, enum: ['Draft', 'Pending approval', 'Sent', 'Revised', 'Approved', 'Rejected', 'Converted'], default: 'Draft' },
  discountApproved: { type: Boolean, default: false },
  clientPO: { number: String, date: Date, file: String },
  advance: Number,
  createdBy: { type: Id, ref: 'User' },
  sentAt: Date,
}, opts);

// ---------- Client Assets ----------
const AssetSchema = new Schema({
  tag: { type: String, index: true },
  name: String,
  type: { type: String, enum: ['Room', 'Equipment', 'Instrument', 'Utility', 'Warehouse'], default: 'Instrument' },
  client: { type: Id, ref: 'Client', index: true },
  site: String,
  area: String,
  ahu: String,            // AHU / system the room belongs to (rooms of one AHU share one report)
  department: String,
  occupancy: { type: String, default: 'At Rest' },
  isoClass: String,
  make: String, model: String, serial: String, range: String, leastCount: String, accuracy: String,
  roomArea: Number, roomHeight: Number, hepaCount: Number,
  service: String,
  template: String,
  frequencyMonths: { type: Number, default: 12 },
  templates: [String],
  workOrder: { type: Id, ref: 'WorkOrder' },
  lastDone: Date,
  nextDue: { type: Date, index: true },
  lastCertificate: { type: Id, ref: 'Certificate' },
  lastCertNo: String,
  remindersSent: [Number],
}, opts);

// ---------- Work Order ----------
const WorkOrderSchema = new Schema({
  number: { type: String, index: true },
  client: { type: Id, ref: 'Client' },
  site: String,
  quotation: { type: Id, ref: 'Quotation' },
  amc: { type: Id, ref: 'AMC' },
  clientPO: { number: String, date: Date },
  value: Number,
  scope: [{ service: String, test: String, qty: Number, unit: String, done: { type: Number, default: 0 }, standard: String, templates: [String], validityMonths: Number, rate: Number }],
  assetLines: [{ asset: { type: Id, ref: 'Asset' }, line: Number, done: { type: Boolean, default: false }, billed: { type: Boolean, default: false } }],
  siteContact: String,
  priority: { type: String, default: 'Normal' },
  reportFormat: String,
  paymentTerms: String,
  salesOwner: { type: Id, ref: 'User' },
  status: { type: String, enum: ['Open', 'Scheduled', 'In Progress', 'Partially Done', 'Completed', 'Closed'], default: 'Open' },
  extraScope: [{ text: String, status: { type: String, default: 'Requested' }, by: String, at: Date }],
}, opts);

// ---------- Reference instruments & kits ----------
const RefInstrumentSchema = new Schema({
  code: { type: String, index: true },
  name: String,
  make: String, model: String, serial: String, range: String, accuracy: String, uncertainty: String,
  usedFor: String,
  calLab: String, calCertNo: String, calDate: Date, dueDate: Date,
  calRequired: { type: Boolean, default: true },
  kit: { type: Id, ref: 'Kit' },
  status: { type: String, enum: ['Valid', 'Due Soon', 'Expired', 'Sent for Cal', 'No Cal Req'], default: 'Valid' },
  unlockedUntil: Date,
  unlockReason: String,
  sentForCal: { lab: String, sentOn: Date, expectedBack: Date, backup: String, cost: Number },
  certFile: String,
}, opts);

const KitSchema = new Schema({
  code: String,
  name: String,
  issuedTo: { type: Id, ref: 'User' },
  issuedFrom: Date, issuedTill: Date,
}, opts);

// ---------- Jobs (visits) ----------
const ReadingSchema = new Schema({
  asset: { type: Id, ref: 'Asset' },
  template: String,
  test: String,
  instruments: [String],
  data: Mixed,      // raw readings
  result: Mixed,    // calculated values
  pass: Boolean,
  remark: String,
  photos: [String],
  at: { type: Date, default: Date.now },
});

const JobSchema = new Schema({
  number: { type: String, index: true },
  workOrder: { type: Id, ref: 'WorkOrder' },
  client: { type: Id, ref: 'Client' },
  site: String,
  service: String,
  engineers: [{ type: Id, ref: 'User' }],
  kit: { type: Id, ref: 'Kit' },
  kits: [{ type: Id, ref: 'Kit' }],
  instruments: [{ type: Id, ref: 'RefInstrument' }], // extra master instruments taken for this visit (besides the kit)
  dateFrom: Date, dateTo: Date,
  assets: [{ type: Id, ref: 'Asset' }],
  scopeNote: String,
  status: { type: String, enum: ['Assigned', 'Started', 'Data Entered', 'Submitted', 'QA Approved', 'Returned'], default: 'Assigned' },
  checkIn: { at: Date, lat: Number, lng: Number },
  checkOut: { at: Date, lat: Number, lng: Number },
  readings: [ReadingSchema],
  clientSign: { name: String, image: String, at: Date },
  engineerSign: { name: String, image: String, at: Date },
  qa: { by: { type: Id, ref: 'User' }, at: Date, remark: String, checklist: [String] },
  returnRemark: String,
  corrections: [{ by: String, at: Date, field: String, old: Mixed, new: Mixed, reason: String }],
  deviation: { raised: Boolean, text: String },
}, opts);

// ---------- Certificates ----------
const CertificateSchema = new Schema({
  number: { type: String, index: true, unique: true, sparse: true },
  reportNo: { type: String, index: true },   // Ennovius report no. (one per AHU / equipment / location per visit)
  reportGroup: String,
  verifyCode: { type: String, index: true },
  job: { type: Id, ref: 'Job' },
  workOrder: { type: Id, ref: 'WorkOrder' },
  client: { type: Id, ref: 'Client', index: true },
  asset: { type: Id, ref: 'Asset' },
  assetTag: String, assetName: String, area: String, site: String, isoClass: String,
  test: String, template: String, service: String,
  testDate: Date, issueDate: Date, nextDue: Date,
  instruments: [{ code: String, name: String, serial: String, calCertNo: String, validTill: Date }],
  reading: Mixed,
  pass: Boolean,
  observation: String,
  testedBy: String, approvedBy: String,
  status: { type: String, enum: ['Generated', 'Signed', 'Issued', 'Valid', 'Due Soon', 'Expired', 'Superseded'], default: 'Issued' },
  version: { type: Number, default: 0 },
  amendReason: String,
  invoice: { type: Id, ref: 'Invoice' },
}, opts);

// ---------- Invoices & payments ----------
const InvoiceSchema = new Schema({
  number: { type: String, index: true },
  date: { type: Date, default: Date.now },
  dueDate: Date,
  client: { type: Id, ref: 'Client' },
  workOrder: { type: Id, ref: 'WorkOrder' },
  amc: { type: Id, ref: 'AMC' },
  poRef: String,
  placeOfSupply: String,
  sac: { type: String, default: '998346' },
  items: [{ description: String, sac: String, qty: Number, rate: Number, amount: Number }],
  certificates: [{ type: Id, ref: 'Certificate' }],
  taxable: Number, cgst: Number, sgst: Number, igst: Number, total: Number,
  received: { type: Number, default: 0 }, tds: { type: Number, default: 0 }, balance: Number,
  status: { type: String, enum: ['Draft', 'Issued', 'Part Paid', 'Paid', 'Overdue', 'Cancelled'], default: 'Draft' },
  locked: { type: Boolean, default: false },
  remindersSent: [Number],
  creditNotes: [{ number: String, date: Date, amount: Number, reason: String }],
  site: String, notes: String,
  quotation: { type: Id, ref: 'Quotation' }, proforma: { type: Id, ref: 'Proforma' },
  revision: { type: Number, default: 0 }, revisionReason: String, revisions: [Mixed], // revised invoice: same number, Rev. 1, 2…
}, opts);

// ---------- Proforma invoice (not a tax invoice; can be converted to a tax invoice) ----------
const ProformaSchema = new Schema({
  number: { type: String, index: true },
  date: { type: Date, default: Date.now }, validTill: Date,
  client: { type: Id, ref: 'Client' }, quotation: { type: Id, ref: 'Quotation' }, workOrder: { type: Id, ref: 'WorkOrder' },
  poRef: String, placeOfSupply: String, site: String, sac: { type: String, default: '998346' },
  items: [{ description: String, sac: String, qty: Number, rate: Number, amount: Number }],
  taxable: Number, cgst: Number, sgst: Number, igst: Number, total: Number,
  status: { type: String, enum: ['Draft', 'Issued', 'Converted', 'Cancelled'], default: 'Draft' },
  notes: String, invoice: { type: Id, ref: 'Invoice' },
}, opts);

// ---------- Purchase order (Ennovius → vendor) ----------
const PurchaseOrderSchema = new Schema({
  number: { type: String, index: true },
  date: { type: Date, default: Date.now }, deliveryDate: Date, deliverTo: String, reference: String,
  vendor: { name: String, address: String, state: String, gstin: String, contact: String, mobile: String, email: String },
  workOrder: { type: Id, ref: 'WorkOrder' },
  items: [{ description: String, hsn: String, qty: Number, unit: String, rate: Number, amount: Number }],
  gstRate: { type: Number, default: 18 },
  taxable: Number, cgst: Number, sgst: Number, igst: Number, total: Number,
  terms: [String], notes: String,
  status: { type: String, enum: ['Draft', 'Issued', 'Received', 'Closed', 'Cancelled'], default: 'Draft' },
  createdBy: { type: Id, ref: 'User' },
}, opts);

const PaymentSchema = new Schema({
  invoice: { type: Id, ref: 'Invoice' },
  client: { type: Id, ref: 'Client' },
  date: { type: Date, default: Date.now },
  mode: { type: String, default: 'NEFT' },
  ref: String,
  amount: Number,
  tds: { type: Number, default: 0 },
  advance: { type: Boolean, default: false },
}, opts);

// ---------- AMC ----------
const AMCSchema = new Schema({
  number: String,
  type: { type: String, enum: ['AMC', 'Rate Contract'], default: 'AMC' },
  client: { type: Id, ref: 'Client' },
  services: String,
  from: Date, to: Date,
  visitsPerYear: Number,
  value: Number,
  billing: { type: String, default: 'Per visit' },
  visits: [{ planned: Date, scope: String, workOrder: { type: Id, ref: 'WorkOrder' }, status: { type: String, default: 'Planned' } }],
  status: { type: String, default: 'Active' },
}, opts);

// ---------- Expenses / claims ----------
const ExpenseSchema = new Schema({
  kind: { type: String, enum: ['Claim', 'Office'], default: 'Claim' },
  engineer: { type: Id, ref: 'User' },
  job: { type: Id, ref: 'Job' },
  date: { type: Date, default: Date.now },
  category: String, // Travel, Stay, Food, Consumables, Master cal, Other
  description: String,
  km: Number,
  amount: Number,
  bill: String,
  status: { type: String, enum: ['Pending', 'Ops Approved', 'Approved', 'Rejected', 'Paid'], default: 'Pending' },
}, opts);

// ---------- Documents ----------
const DocumentSchema = new Schema({
  docNo: String, title: String, category: String, version: String,
  effective: Date, reviewDue: Date, owner: String, file: String,
}, opts);

// ---------- Portal requests ----------
const RequestSchema = new Schema({
  client: { type: Id, ref: 'Client' },
  by: { type: Id, ref: 'User' },
  type: String, site: String, details: String,
  status: { type: String, default: 'Open' },
}, opts);

// ---------- Activity log (append-only) ----------
const ActivitySchema = new Schema({
  at: { type: Date, default: Date.now, index: true },
  user: String, userId: Id, role: String,
  action: String, entity: String, entityId: String,
  old: Mixed, new: Mixed, reason: String, ip: String, device: String,
});
ActivitySchema.pre(['updateOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'updateMany'], function () {
  throw new Error('Activity log is append-only');
});

// ---------- Notifications (WhatsApp / email outbox) ----------
const NotificationSchema = new Schema({
  channel: String, to: String, subject: String, body: String,
  status: { type: String, default: 'Queued' }, meta: Mixed,
  forUser: { type: Id, ref: 'User' }, read: { type: Boolean, default: false },
}, opts);

// ---------- Settings & counters ----------
const SettingSchema = new Schema({ key: { type: String, unique: true }, value: Mixed }, opts);
const CounterSchema = new Schema({ key: { type: String, unique: true }, seq: { type: Number, default: 0 } });

module.exports = {
  User: mongoose.model('User', UserSchema),
  Lead: mongoose.model('Lead', LeadSchema),
  Client: mongoose.model('Client', ClientSchema),
  Survey: mongoose.model('Survey', SurveySchema),
  Quotation: mongoose.model('Quotation', QuotationSchema),
  Asset: mongoose.model('Asset', AssetSchema),
  WorkOrder: mongoose.model('WorkOrder', WorkOrderSchema),
  RefInstrument: mongoose.model('RefInstrument', RefInstrumentSchema),
  Kit: mongoose.model('Kit', KitSchema),
  Job: mongoose.model('Job', JobSchema),
  Certificate: mongoose.model('Certificate', CertificateSchema),
  Invoice: mongoose.model('Invoice', InvoiceSchema),
  Proforma: mongoose.model('Proforma', ProformaSchema),
  PurchaseOrder: mongoose.model('PurchaseOrder', PurchaseOrderSchema),
  Payment: mongoose.model('Payment', PaymentSchema),
  AMC: mongoose.model('AMC', AMCSchema),
  Expense: mongoose.model('Expense', ExpenseSchema),
  Document: mongoose.model('Document', DocumentSchema),
  Request: mongoose.model('Request', RequestSchema),
  Activity: mongoose.model('Activity', ActivitySchema),
  Notification: mongoose.model('Notification', NotificationSchema),
  Setting: mongoose.model('Setting', SettingSchema),
  Counter: mongoose.model('Counter', CounterSchema),
};
