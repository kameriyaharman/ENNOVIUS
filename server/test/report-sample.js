const path=__dirname+'/../src/services/';
const core=require(path+'core'); const defs=require(path+'defaults');
core.getSetting=async k=>defs[k];
const {reportPdf}=require(path+'report');
const {runCalc}=require(path+'calc');
const fs=require('fs');
const tpl=c=>defs.templates.find(t=>t.code===c);
const mk=(asset,code,data)=>{const t=tpl(code);const r=runCalc(t.calc,{isoClass:asset.isoClass,area:asset.roomArea,roomVolume:asset.roomArea*asset.roomHeight,equipment:asset.type==='Equipment',...data},t.limits);return {asset:asset._id,template:code,testDate:new Date('2026-11-14'),nextDue:new Date('2027-11-13'),verifyCode:'abc',instruments:[{code:'AN-03',name:'Air Capture Hood',make:'TSI',model:'8380',serial:'T83801434004',calDate:new Date('2026-02-20'),validTill:new Date('2027-02-19')},{code:'PH-03',name:'Aerosol Photometer',make:'ATI',model:'ATI 2I',serial:'32267',calDate:new Date('2026-03-31'),validTill:new Date('2027-03-30')}],reading:{calc:t.calc,data,result:{...r,calc:t.calc}}}};
const r1={_id:'1',type:'Room',name:'2.4 m Wide Primary Corridor',tag:'G028',ahu:'GF-AHU-01',department:'Powder Manufacturing',isoClass:'ISO 8',roomArea:56,roomHeight:3};
const r2={_id:'2',type:'Room',name:'2.5 m Wide Primary Corridor',tag:'G029',ahu:'GF-AHU-01',department:'Powder Manufacturing',isoClass:'ISO 8',roomArea:76,roomHeight:3};
const certs=[];
for(const r of [r1,r2]){certs.push(mk(r,'HV-VEL',{filters:[{id:'A01/HF/04',areaFt2:4,readings:[120,125,130,128,122]},{id:'A01/HF/05',areaFt2:4,readings:[130,131,129,128,133]},{id:'A01/HF/09',areaFt2:4,readings:[125,126,124,127,123]}]}));
certs.push(mk(r,'HV-PAO',{upstream:33,filters:[{id:'A01/HF/04',leak:0.0001},{id:'A01/HF/05',leak:0.018,retest:0.0005}]}));
certs.push(mk(r,'HV-NVPC',{locations:Array.from({length:14},(_,i)=>({p05:300000+i*1000,p50:5000+i*100}))}));}
certs.push(mk(r2,'HV-REC',{minutes:5,rows:[{status:'ON',time:'15:03:16',p05:24920,p50:4720},{status:'OFF',time:'15:05:26',p05:10172980,p50:1730920},{status:'ON',time:'15:06:26',p05:7208160,p50:1157140},{status:'ON',time:'15:10:26',p05:16500,p50:2700}]}));
const client={name:'XYZ Pharma',sites:[{name:'Unit-1',address:'Plot 45, GIDC Vapi'}]};
for (const g of [false,true]) reportPdf(fs.createWriteStream(`/tmp/area${g?'-g':''}.pdf`),{reportNo:'ESPL0022627/GF-AHU-01',certs,assets:[r1,r2],client,site:'Unit-1',job:{},testedBy:'Rakesh S.',approvedBy:'Neha Joshi',graphs:g,baseUrl:'https://x'});
const bsc={_id:'3',type:'Equipment',name:'Bio Safety Cabinet',tag:'QMD/015',make:'Innixi Solutions',area:'Culture Transfer',department:'QC Micro',isoClass:'ISO 5'};
reportPdf(fs.createWriteStream('/tmp/equip.pdf'),{reportNo:'ESPL0012627/QMD/015',certs:[mk(bsc,'HV-VEL',{filters:[{id:'F-1',areaFt2:4,readings:[85,95,94,79,100]}]}),mk(bsc,'HV-PAO',{upstream:100,filters:[{id:'F-1',leak:0.0007}]}),mk(bsc,'HV-NVPC',{area:1,locations:[{p05:452,p50:1}]})],assets:[bsc],client,site:'Unit-1',job:{},testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
const ca={_id:'4',type:'Utility',name:'Comp. air point',tag:'CA-018',area:'Capsule Filling',department:'Production',service:'Compressed Air / N₂'};
reportPdf(fs.createWriteStream('/tmp/ca.pdf'),{reportNo:'ESPL0012627/CA-018',certs:[mk(ca,'CA-V-01',{checks:defs.templates.find(t=>t.code==='CA-V-01').limits.checks.map((c,i)=>({...c,value:[-53.2,0,120,0,300][i],tube:i===1?'Gastec 109AD QC 31104 Valid 11/2027':''}))})],assets:[ca],client,site:'Unit-1',job:{},testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
// ---- calibration formats ----
const std=(name,code,range,cer,cal,due)=>({name,code,range,calCertNo:cer,calDate:new Date(cal),validTill:new Date(due)});
const calc=(asset,code,data,instruments)=>{const c=mk(asset,code,data);c.instruments=instruments;c.reportNo=`IS1253${'2627'}/${asset.tag}`;c.testDate=new Date('2026-10-20');c.nextDue=new Date('2027-10-19');return c;};
const tis={_id:'5',type:'Instrument',name:'Temperature Indicator With Sensor',tag:'MB-TIS-003',make:'HK',range:'-30 to 300 °C',leastCount:'0.1 °C',accuracy:'± 1°C',department:'Microbiology',area:'Incubator Room'};
const ps={_id:'6',type:'Instrument',name:'Pressure Switch',tag:'PD-PS-003',make:'Orion',range:'0 to 7 bar',leastCount:'0.5 bar',accuracy:'± 2 % F.S.',department:'Production',area:'Autoclave Loading Main Air (R-052/1)'};
const mg={_id:'7',type:'Instrument',name:'Magnehelic Gauge',tag:'APC/GL/MG/052',make:'Sensocon',range:'-60 To 60 Pascal',leastCount:'2 Pascal',accuracy:'± 2 % F.S.',department:'Engineering',area:'Engineering'};
reportPdf(fs.createWriteStream('/tmp/cal-te.pdf'),{reportNo:'IS12532627/MB-TIS-003',certs:[calc(tis,'CAL-TE-01',{mode:'single',unit:'°C',toleranceAbs:1,instType:'Digital',equipment:'BOD Incubator',equipmentId:'MB-BOD-001',ambientT:22.8,ambientRH:53,points:[[-20.2,-20.1],[50.2,50.1],[100.1,100.2],[200.2,200.0],[299.9,300.0]].map(([up,s])=>({up,std:s}))},[std('Temperature Controller with sensor','IS/HS-01','(-30) to 400 °C','2526/0215/01-01','2026-02-15','2027-02-14')])],assets:[tis],client,site:'Unit-1',testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
reportPdf(fs.createWriteStream('/tmp/cal-ps.pdf'),{reportNo:'IS12542627/PD-PS-003',certs:[calc(ps,'CAL-PS-01',{mode:'switch',unit:'bar',fullScale:7,accuracyPct:2,instType:'Digital',equipment:'Autoclave',equipmentId:'PD-AVT-001',ambientT:23.1,ambientRH:54,points:[{set:3.5,reset:3.2}]},[std('PRESSURE GAUGE','IS/PG-05','-1 to 40 bar','2627/0625/15-01','2026-06-25','2027-06-24'),std('Digital Multimeter','IS/DMM/04','As Per Manual','2627/0508/05-03','2026-05-08','2027-05-07')])],assets:[ps],client,site:'Unit-1',testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
reportPdf(fs.createWriteStream('/tmp/cal-mg.pdf'),{reportNo:'IS12552627/APC/GL/MG/052',certs:[calc(mg,'CAL-DP-01',{mode:'updown',unit:'Pascal',fullScale:120,accuracyPct:2,instType:'Analog',ambientT:'25',ambientRH:'NMT 60',points:[[-60,-59.6,60,60.7],[-30,-29.4,30,30.4],[0,0,0,0],[30,30.6,-30,-29.6],[60,60.7,-60,-59.4]].map(([up,s,down,sd])=>({up,std:s,down,stdDown:sd}))},[std('DIGITAL MANOMETER','IS/DM/01','0 to 1000 pa','2627/0429/01-01','2026-04-29','2027-04-28')])],assets:[mg],client,site:'Unit-1',testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
// ---- validation (thermal mapping) formats ----
const tm=(h,m,s)=>{const t=h*3600+m*60+s;return [Math.floor(t/3600)%24,Math.floor(t/60)%60,t%60].map(x=>String(x).padStart(2,'0')).join(':')};
const series=(n,startH,startM,startS,stepSec,chs,fn)=>Array.from({length:n},(_,i)=>[tm(startH,startM,startS+i*stepSec),...chs.map((c,k)=>Math.round(fn(i,k)*10)/10)]);
const P=(n,p='P')=>Array.from({length:n},(_,i)=>p+(i+1));
const mapCert=(asset,code,data,reportNo,instr)=>{const c=mk(asset,code,data);c.reportNo=reportNo;c.instruments=instr;c.testDate=new Date('2026-09-15');c.nextDue=new Date('2027-09-14');return c;};
const dl=Array.from({length:9},(_,i)=>({code:`IS/DL/0${i+1}`,name:'Data Logger',make:'R-TEK',serial:`RT-58${i}`,calCertNo:`2627/0412/0${i+1}-01`,range:'(-30) to 70°C & 0 to 100 % RH',accuracy:'± 0.5°C & ± 3%RH',calDate:new Date('2026-04-12'),validTill:new Date('2027-04-11')}));
const masters=[{name:'Relative Humidity and Temperature Meter with Sensor',makeModel:'Testo / 635',serial:'CH/T/RHTS/01',certNo:'HTC/2026/02/596',due:'2027-02-10'},{name:'Master Temperature Sensor (RTD PT 100) With Digital Thermometer',makeModel:'Tempsens',serial:'CH/T/MSRTD/01',certNo:'CC2840200028F',due:'2027-03-02'}];
const bod={_id:'8',type:'Equipment',name:'BOD Incubator',tag:'DKM/19/19.6',make:'Uttam Scientific',area:'Conjugate & Sheet Drying Room'};
const ch9=P(9);
reportPdf(fs.createWriteStream('/tmp/val-eq.pdf'),{reportNo:'IS0952627/DKM/19/19.6',certs:[mapCert(bod,'MP-EQ-01',{format:'equipment',setPoint:45,tolerance:2,range:{tMin:43,tMax:47},interval:5,hours:24,masters,
  loggers:ch9.map((p,i)=>({pos:p,id:`IS/DL/0${i+1}`,ch:p,level:['Top','Top','Top','Middle','Middle','Middle','Bottom','Bottom','Bottom'][i]})),
  cycles:[{type:'Loaded Cycle',date:'2026-09-15',endDate:'2026-09-16',start:'11:00:00',end:'11:00:00',channels:ch9,rows:series(289,11,0,0,300,ch9,(i,k)=>45+0.4*Math.sin(i/20+k)+(k-4)*0.15)},
   {type:'Door Opening Cycle',events:[{desc:'Door Open',date:'2026-09-16',time:'11:05:00'},{desc:'Door Close',date:'2026-09-16',time:'11:10:00'}],minutes:5,recoverMin:25},
   {type:'Power Failure Cycle',events:[{desc:'Power Off',date:'2026-09-16',time:'12:00:00'},{desc:'Power On',date:'2026-09-16',time:'12:30:00'}],minutes:30,recoverMin:10}]},'IS0952627/DKM/19/19.6',dl)],assets:[bod],client,site:'Unit-1',testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
const ac={_id:'9',type:'Equipment',name:'Vertical Autoclave',tag:'AUT-1',make:'NA',serial:'NA'};
const ch6=P(6);
const acCycle=(type,date,h,m,s,seed)=>({type,date,start:tm(h,m,s),sterStart:tm(h,m,s+50*60),sterEnd:tm(h,m,s+65*60),end:tm(h,m,s+79*60+30),channels:ch6,
  rows:series(160,h,m,s,30,ch6,(i,k)=>{const t=i*30/60; if(t<50) return 30+92*Math.min(1,(t/50)**1.6)-(k%3)*0.4; if(t<=65) return 122.2+0.25*Math.sin(i/3+k+seed)+(k===4?0.2:0)-(k===1?0.2:0); return 122-(t-65)*5.5;})});
reportPdf(fs.createWriteStream('/tmp/val-ac.pdf'),{reportNo:'IS1312627/AUT-1',certs:[mapCert(ac,'MP-AC-01',{format:'autoclave',setPoint:121,range:{tMin:121,tMax:124},interval:0.5,sterMinutes:15,masters:[{name:'Precision Calibrator',makeModel:'Radix/Radical',serial:'113012248',certNo:'NI/2606/061/007',due:'2027-06-14'}],
  loggers:ch6.map((p,i)=>({pos:p,id:`IS/TC/02${i+1}`,serial:`260520-0${i+1}`,certNo:`2627/0526/01-0${i+1}`,ch:`Ch-${i+1}`,level:['Top','Top','Bottom','Middle','Middle','Middle'][i]})),
  cycles:[acCycle('Empty Chamber Heat Distribution Cycle','2026-11-18',15,40,20,0),acCycle('Half Load Heat Distribution Cycle','2026-11-19',10,40,10,1),acCycle('Full Load Heat Penetration Cycle','2026-11-19',14,10,0,2)]},'IS1312627/AUT-1',[{code:'IS/TDL/001',name:'Universal Data Logger (16 CH)',make:'Ambetronics',serial:'3960619',calCertNo:'2026/0310/01-02',range:'(-100) to 400 °C',accuracy:'± 0.5°C',calDate:new Date('2026-03-10'),validTill:new Date('2027-03-09')}])],assets:[ac],client,site:'Unit-1',testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
const hall={_id:'10',type:'Room',name:'Packing Hall',tag:'---',department:'Packing',ahu:'AHU-07'};
const l9=P(9,'L');
reportPdf(fs.createWriteStream('/tmp/val-room.pdf'),{reportNo:'IS0452627/Packing-Hall',certs:[mapCert(hall,'MP-01',{format:'room',setPoint:25,tolerance:2,range:{tMin:23,tMax:27,rhMax:60},interval:15,hours:24,masters,
  loggers:l9.map((p,i)=>({pos:p,id:`IS/DL/0${i+1}`,ch:p})),
  cycles:[{type:'Mapping',date:'2026-09-15',endDate:'2026-09-16',start:'13:00:00',end:'13:00:00',channels:l9,rows:series(97,13,0,0,900,l9,(i,k)=>24.6+0.6*Math.sin(i/10+k/2)+(k-4)*0.08),rhRows:series(97,13,0,0,900,l9,(i,k)=>48+4*Math.sin(i/12+k/3)+k*0.5)}]},'IS0452627/Packing-Hall',dl)],assets:[hall],client,site:'Unit-1',testedBy:'Rakesh S.',approvedBy:'Neha Joshi',baseUrl:'https://x'});
