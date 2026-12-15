// Default settings — all editable by Super Admin from Settings.
// Limits are typical industry values; Ennovius QA must confirm per their SOPs before go-live.

const company = {
  name: 'Ennovius Solutions Pvt. Ltd.',
  address: 'Gala No.28, Pilot Industrial Estate, Navghar, Vasai (E) – 401208',
  state: 'Maharashtra',
  gstin: '27AAJCE4896N1ZQ',
  phone: '+91-7499202971',
  email: 'info@ennovius.in',
  bank: 'Bank: — · A/c: — · IFSC: — (update in Settings)',
  website: 'ennovius.in',
};

const services = ['HVAC Validation', 'Equipment Validation', 'Instrument Calibration', 'Temp & RH Mapping', 'Compressed Air / N₂', 'Pure Steam Test', 'CSV / PLC Validation', 'Material Supply', 'Other Services'];

const templates = [
  { code: 'HV-VEL', name: 'Air velocity & ACPH', service: 'HVAC Validation', calc: 'velocity', standard: 'ISO 14644-3', validityMonths: 12, prefix: 'HV', limits: { velFpmMin: 72, velFpmMax: 108, velLabel: '90±20% ft/min', acphMin: { 'ISO 6': 30, 'ISO 7': 20, 'ISO 8': 20 } } },
  { code: 'HV-PAO', name: 'Filter leak (PAO)', service: 'HVAC Validation', calc: 'pao', standard: 'ISO 14644-3', validityMonths: 12, prefix: 'HV', limits: { maxLeak: 0.01 } },
  { code: 'HV-NVPC', name: 'Non-viable particle count', service: 'HVAC Validation', calc: 'nvpc', standard: 'ISO 14644-1:2015', validityMonths: 12, prefix: 'HV', limits: {} },
  { code: 'HV-REC', name: 'Recovery test', service: 'HVAC Validation', calc: 'recovery', standard: 'ISO 14644-3', validityMonths: 12, prefix: 'HV', limits: { maxMinutes: 15 } },
  { code: 'HV-DP', name: 'Differential pressure', service: 'HVAC Validation', calc: 'dp', standard: 'WHO TRS 961', validityMonths: 12, prefix: 'HV', limits: { minPa: 10 } },
  { code: 'HV-LUX', name: 'Lux & sound level', service: 'HVAC Validation', calc: 'luxsound', standard: 'In-house SOP', validityMonths: 12, prefix: 'HV', limits: { luxMin: 300, soundMax: 75 } },
  { code: 'CAL-PG-01', name: 'Pressure gauge calibration', service: 'Instrument Calibration', calc: 'calibration', standard: 'DKD-R 6-1', validityMonths: 12, prefix: 'CA', limits: { mode: 'updown', unit: 'bar' } },
  { code: 'CAL-PS-01', name: 'Pressure switch calibration', service: 'Instrument Calibration', calc: 'calibration', standard: 'In-house SOP', validityMonths: 12, prefix: 'CA', limits: { mode: 'switch', unit: 'bar' } },
  { code: 'CAL-DP-01', name: 'Magnehelic / DP gauge', service: 'Instrument Calibration', calc: 'calibration', standard: 'In-house SOP', validityMonths: 12, prefix: 'CA', limits: { mode: 'updown', unit: 'Pascal' } },
  { code: 'CAL-TE-01', name: 'Temperature sensor / indicator / controller / IR gun', service: 'Instrument Calibration', calc: 'calibration', standard: 'In-house SOP', validityMonths: 12, prefix: 'CA', limits: { mode: 'single', unit: '°C' } },
  { code: 'CAL-RH-01', name: 'RH sensor', service: 'Instrument Calibration', calc: 'calibration', standard: 'In-house SOP', validityMonths: 12, prefix: 'CA', limits: { mode: 'single', unit: '% RH' } },
  { code: 'CAL-WB-01', name: 'Weighing balance', service: 'Instrument Calibration', calc: 'calibration', standard: 'OIML R76', validityMonths: 12, prefix: 'CA', limits: { mode: 'single', unit: 'g' } },
  { code: 'CA-V-01', name: 'Compressed air / N₂ quality', service: 'Compressed Air / N₂', calc: 'checks', standard: 'ISO 8573-1', validityMonths: 12, prefix: 'CA-V', limits: { checks: [
    { param: 'Dew point (°C)', limit: -40, op: '<=' }, { param: 'Oil (mg/m³)', limit: 0.1, op: '<=' },
    { param: 'Particles ≥0.5µm (/m³)', limit: 352000, op: '<=' }, { param: 'CO (ppm)', limit: 5, op: '<=' }, { param: 'CO₂ (ppm)', limit: 500, op: '<=' }] } },
  { code: 'PS-01', name: 'Pure steam quality', service: 'Pure Steam Test', calc: 'checks', standard: 'BS EN 285', validityMonths: 12, prefix: 'PS', limits: { checks: [
    { param: 'Dryness value', limit: 0.95, op: '>=' }, { param: 'NCG (%)', limit: 3.5, op: '<=' }, { param: 'Superheat (°C)', limit: 25, op: '<=' }] } },
  { code: 'MP-01', name: 'Temperature & RH mapping (room / warehouse / cold room)', service: 'Temp & RH Mapping', calc: 'mapping', standard: 'WHO TRS 961 Annex 9', validityMonths: 24, prefix: 'MP', limits: { tMin: 2, tMax: 8, format: 'room' } },
  { code: 'MP-EQ-01', name: 'Equipment temperature mapping (incubator / oven / fridge / chamber)', service: 'Equipment Validation', calc: 'mapping', standard: 'In-house SOP', validityMonths: 12, prefix: 'MP', limits: { tMin: 43, tMax: 47, format: 'equipment' } },
  { code: 'MP-AC-01', name: 'Autoclave heat distribution / penetration (F0)', service: 'Equipment Validation', calc: 'mapping', standard: 'HTM 2010 / EN 285', validityMonths: 12, prefix: 'MP', limits: { tMin: 121, tMax: 124, format: 'autoclave', tRef: 121, z: 10 } },
  { code: 'CSV-01', name: 'CSV / PLC IQ-OQ-PQ', service: 'CSV / PLC Validation', calc: 'checklist', standard: 'GAMP 5', validityMonths: 12, prefix: 'CSV', limits: {} },
];

const rateCard = [
  { service: 'HVAC Validation', description: 'OT / clean room – Velocity, ACPH, PAO, NVPC, Recovery, DP, Lux, Sound', unit: 'Room', rate: 12000, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-REC', 'HV-DP', 'HV-LUX'] },
  { service: 'HVAC Validation', description: 'ISO 8 rooms – Velocity, ACPH, PAO, NVPC, DP', unit: 'Room', rate: 7500, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-DP'] },
  { service: 'Equipment Validation', description: 'LAF – velocity, PAO, NVPC, lux, sound', unit: 'Nos', rate: 3500, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-LUX'] },
  { service: 'Equipment Validation', description: 'Bio Safety Cabinet', unit: 'Nos', rate: 4500, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC'] },
  { service: 'Equipment Validation', description: 'Pass box (dynamic)', unit: 'Nos', rate: 3000, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC'] },
  { service: 'Instrument Calibration', description: 'Pressure / Magnehelic gauges', unit: 'Nos', rate: 450, templates: ['CAL-PG-01'] },
  { service: 'Instrument Calibration', description: 'Temp/RH indicator + data logger', unit: 'Nos', rate: 650, templates: ['CAL-TE-01'] },
  { service: 'Instrument Calibration', description: 'Weighing balance', unit: 'Nos', rate: 800, templates: ['CAL-WB-01'] },
  { service: 'Temp & RH Mapping', description: 'Cold room / warehouse mapping – 72 h', unit: 'Area', rate: 35000, templates: ['MP-01'] },
  { service: 'Compressed Air / N₂', description: 'User point – dew point, particles, oil, CO, CO₂', unit: 'Point', rate: 10500, templates: ['CA-V-01'] },
  { service: 'Pure Steam Test', description: 'Dryness, NCG, Superheat (BS EN 285)', unit: 'Point', rate: 9000, templates: ['PS-01'] },
  { service: 'CSV / PLC Validation', description: 'IQ/OQ/PQ per system', unit: 'System', rate: 45000, templates: ['CSV-01'] },
];

const terms = [
  'Payment: 50% advance, balance within 30 days of report.',
  'Reports within 7 working days after completion.',
  'Traceable master instruments (NABL certificates attached).',
  'Client to provide shutdown / access & utilities.',
  'Travel included within 100 km of Vasai.',
];

const reminders = { dueDays: [60, 30, 15, 0], refDays: [30, 15, 7], invoiceOverdueDays: [7, 15, 30], discountApprovalAbove: 10 };

const numbering = {
  quotation: 'ENV/QT/{FY}/{####}',
  workOrder: 'WO-{####}',
  job: 'JB-{YYMM}-{###}',
  invoice: 'ENV/INV/{FY}/{####}',
  proforma: 'ENV/PI/{FY}/{####}',
  purchaseOrder: 'ENV/PO/{FY}/{####}',
  certificate: 'ENV/{PREFIX}/{FY}/{####}',
  report: 'ESPL{###}{FY4}/{TAG}',
  calReport: 'IS{####}{FY4}/{TAG}',
  lead: 'LD-{####}',
  amc: 'AMC-{###}',
};

module.exports = { company, services, templates, rateCard, terms, reminders, numbering };
