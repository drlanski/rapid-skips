import { useState, useEffect, useRef, useCallback } from "react";

// ═══════════════════════════════════════════════════════════════════════════
// SUPABASE CONFIG — paste your values from supabase.com → Settings → API
// ═══════════════════════════════════════════════════════════════════════════
const SUPABASE_URL  = "https://vqcwqubeqwvqqrzzgfqm.supabase.co";
const SUPABASE_KEY  = "sb_publishable_M4ifChrvXlkLup9DOKgOlw_3O_Dmf0G";

// ── Supabase client (no npm needed — uses fetch directly) ─────────────────
const sb = {
  headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json", "Prefer": "return=representation" },
  url: (table, query="") => `${SUPABASE_URL}/rest/v1/${table}${query}`,

  async get(table, query="") {
    const r = await fetch(this.url(table, query), { headers: this.headers });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async insert(table, data) {
    const r = await fetch(this.url(table), { method:"POST", headers: this.headers, body: JSON.stringify(data) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async update(table, id, idCol="id", data) {
    const r = await fetch(this.url(table, `?${idCol}=eq.${encodeURIComponent(id)}`), { method:"PATCH", headers: this.headers, body: JSON.stringify(data) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async upsert(table, data) {
    const r = await fetch(this.url(table), { method:"POST", headers: { ...this.headers, "Prefer":"resolution=merge-duplicates,return=representation" }, body: JSON.stringify(data) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async delete(table, id, idCol="id") {
    const r = await fetch(this.url(table, `?${idCol}=eq.${encodeURIComponent(id)}`), { method:"DELETE", headers: this.headers });
    if (!r.ok) throw new Error(await r.text());
    return true;
  },

  // Storage — upload file, get public URL
  async uploadFile(bucket, path, file) {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
      method:"POST", headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${SUPABASE_KEY}`, "Content-Type": file.type },
      body: file,
    });
    if (!r.ok) throw new Error(await r.text());
    return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
  },
};

// ── DB helpers — convert between app format and DB columns ────────────────
const toJob = (row) => ({
  id: row.id, customer: row.customer, phone: row.phone, email: row.email||"",
  suburb: row.suburb, address: row.address, size: row.size, status: row.status,
  daysOut: row.days_out||0, lat: row.lat||-31.95, lng: row.lng||115.86,
  waste: row.waste||"", price: row.price, paid: row.paid||false, payMethod: row.pay_method||"",
  deliveryDate: row.delivery_date||"", pickupDate: row.pickup_date||"",
  notes: row.notes||[], checklist: row.checklist||{delivered:false,positionConfirmed:false,conditionNoted:false,pickupBooked:false},
  invoiceSent: row.invoice_sent||false, invoiceNum: row.invoice_num||"",
  photos: row.photos||[],
  signature: row.signature_url||row.signature_name||null,
  signatureName: row.signature_name||null,
  onMyWaySent: row.on_my_way_sent||false, reminderSent: row.reminder_sent||false,
});

const fromJob = (j) => ({
  id: j.id, customer: j.customer, phone: j.phone, email: j.email||"",
  suburb: j.suburb, address: j.address, size: j.size, status: j.status,
  days_out: j.daysOut||0, lat: j.lat, lng: j.lng, waste: j.waste||"",
  price: j.price, paid: j.paid||false, pay_method: j.payMethod||"",
  delivery_date: j.deliveryDate||null, notes: j.notes||[], checklist: j.checklist,
  invoice_sent: j.invoiceSent||false, invoice_num: j.invoiceNum||"",
  photos: j.photos||[], signature_url: typeof j.signature==="string"&&j.signature.startsWith("data:")?null:j.signature||null,
  signature_name: j.signatureName||null,
  on_my_way_sent: j.onMyWaySent||false, reminder_sent: j.reminderSent||false,
});

const toInventory = (row) => ({
  id: row.id, size: row.size, physStatus: row.phys_status, condition: row.condition||"Good",
  notes: row.notes||"", lastService: row.last_service||"",
});

const toRating = (row) => ({
  rating: row.rating||0, tags: row.tags||[], note: row.note||"", jobs: row.jobs_count||0,
});

// ── CONFIGURED? ───────────────────────────────────────────────────────────
const IS_CONFIGURED = SUPABASE_URL !== "https://YOUR_PROJECT.supabase.co";

// ── THEME ─────────────────────────────────────────────────────────────────────
const C = {
  blue:"#1e40af",blueMid:"#2563eb",blueSoft:"#eff6ff",blueTint:"#dbeafe",
  border:"#e2e8f0",bg:"#f8fafc",white:"#ffffff",text:"#0f172a",muted:"#64748b",slate:"#334155",
  green:"#15803d",greenSoft:"#f0fdf4",greenBorder:"#bbf7d0",
  red:"#b91c1c",redSoft:"#fef2f2",redBorder:"#fecaca",
  amber:"#b45309",amberSoft:"#fffbeb",amberBorder:"#fde68a",
  purple:"#7c3aed",purpleSoft:"#f5f3ff",purpleBorder:"#ddd6fe",
};
const F = "'DM Sans', sans-serif";

// ── HELPERS ───────────────────────────────────────────────────────────────────
let nextId = 8;
const TODAY = new Date();
const fmtDate = d => d ? new Date(d).toLocaleDateString("en-AU",{day:"numeric",month:"short",year:"numeric"}) : "—";
const fmtShort = d => d ? new Date(d).toLocaleDateString("en-AU",{day:"numeric",month:"short"}) : "—";
const makeDate = daysAgo => { const d=new Date(TODAY); d.setDate(d.getDate()-daysAgo); return d.toISOString().split("T")[0]; };
const fmtTime = () => new Date().toLocaleTimeString("en-AU",{hour:"2-digit",minute:"2-digit"});

// ── STATIC DATA ───────────────────────────────────────────────────────────────
const CUSTOMER_TAGS = ["Good Payer","Reliable","Easy Access","Repeat Customer","Slow Payer","Difficult","Damages Bins","Overfills","Late Canceller","Great Reviews","Burn List"];
const TAG_COLOR = {
  "Good Payer":{bg:C.greenSoft,text:C.green,border:C.greenBorder},
  "Reliable":{bg:C.blueSoft,text:C.blue,border:C.blueTint},
  "Easy Access":{bg:C.blueSoft,text:C.blue,border:C.blueTint},
  "Repeat Customer":{bg:C.purpleSoft,text:C.purple,border:C.purpleBorder},
  "Slow Payer":{bg:C.amberSoft,text:C.amber,border:C.amberBorder},
  "Difficult":{bg:C.redSoft,text:C.red,border:C.redBorder},
  "Damages Bins":{bg:C.redSoft,text:C.red,border:C.redBorder},
  "Overfills":{bg:C.amberSoft,text:C.amber,border:C.amberBorder},
  "Late Canceller":{bg:C.redSoft,text:C.red,border:C.redBorder},
  "Great Reviews":{bg:C.greenSoft,text:C.green,border:C.greenBorder},
  "Burn List":{bg:"#1f0000",text:"#ef4444",border:"#7f1d1d"},
};

const INITIAL_RATINGS = {
  "Mike Travers":{rating:4,tags:["Reliable","Good Payer"],note:"Always on time, easy to deal with.",jobs:3},
  "Sarah Chen":{rating:2,tags:["Slow Payer","Overfills"],note:"Had to chase payment twice. Watch the bin weight.",jobs:2},
  "Dave Nguyen":{rating:5,tags:["Good Payer","Easy Access","Repeat Customer"],note:"Excellent — paid same day every time.",jobs:4},
  "Lisa Park":{rating:3,tags:[],note:"",jobs:1},
  "Tom Walsh":{rating:4,tags:["Good Payer","Easy Access"],note:"Gate code is 4521.",jobs:2},
  "Amy Roberts":{rating:1,tags:["Slow Payer","Difficult","Overfills","Burn List"],note:"Hard to reach. Bin badly overfilled. Never again.",jobs:1},
  "Chris Bell":{rating:5,tags:["Good Payer","Reliable"],note:"Top bloke. Pays cash on delivery.",jobs:2},
};

const INITIAL_INVENTORY = [
  {id:"BIN-4-01",size:"4m³",physStatus:"deployed",condition:"Good",notes:"",lastService:makeDate(30)},
  {id:"BIN-4-02",size:"4m³",physStatus:"available",condition:"Good",notes:"",lastService:makeDate(45)},
  {id:"BIN-4-03",size:"4m³",physStatus:"available",condition:"Fair",notes:"Small dent on left side",lastService:makeDate(60)},
  {id:"BIN-4-04",size:"4m³",physStatus:"repair",condition:"Poor",notes:"Hinge broken, needs welding",lastService:makeDate(90)},
  {id:"BIN-6-01",size:"6m³",physStatus:"deployed",condition:"Good",notes:"",lastService:makeDate(20)},
  {id:"BIN-6-02",size:"6m³",physStatus:"deployed",condition:"Good",notes:"",lastService:makeDate(35)},
  {id:"BIN-6-03",size:"6m³",physStatus:"deployed",condition:"Good",notes:"",lastService:makeDate(15)},
  {id:"BIN-6-04",size:"6m³",physStatus:"available",condition:"Good",notes:"",lastService:makeDate(25)},
  {id:"BIN-6-05",size:"6m³",physStatus:"repair",condition:"Poor",notes:"Rust on base",lastService:makeDate(120)},
  {id:"BIN-8-01",size:"8m³",physStatus:"deployed",condition:"Good",notes:"",lastService:makeDate(7)},
  {id:"BIN-8-02",size:"8m³",physStatus:"deployed",condition:"Good",notes:"",lastService:makeDate(7)},
  {id:"BIN-8-03",size:"8m³",physStatus:"available",condition:"Good",notes:"",lastService:makeDate(14)},
  {id:"BIN-8-04",size:"8m³",physStatus:"retired",condition:"Write-off",notes:"Hit by truck — beyond repair",lastService:makeDate(200)},
];

const PHYS_STATUS = {
  available:{label:"Available",color:"#15803d",bg:C.greenSoft,border:C.greenBorder},
  deployed:{label:"Deployed",color:"#2563eb",bg:C.blueSoft,border:C.blueTint},
  repair:{label:"In Repair",color:"#b45309",bg:C.amberSoft,border:C.amberBorder},
  retired:{label:"Retired",color:"#64748b",bg:"#f1f5f9",border:"#cbd5e1"},
};

// jobs now include photos:[], signature:null, onMyWaySent:false, reminderSent:false
const INITIAL_JOBS = [
  {id:"B001",customer:"Mike Travers",phone:"0411 222 333",email:"mike@email.com",suburb:"Belmont",address:"42 Great Eastern Hwy",size:"6m³",status:"active",daysOut:3,lat:-31.945,lng:115.930,waste:"Mixed Reno",price:570,paid:false,payMethod:"",deliveryDate:makeDate(3),notes:[{date:makeDate(3),text:"Placed beside driveway, green gate"}],checklist:{delivered:true,positionConfirmed:true,conditionNoted:false,pickupBooked:false},invoiceSent:false,invoiceNum:"INV-001",photos:[],signature:null,onMyWaySent:false,reminderSent:false},
  {id:"B002",customer:"Sarah Chen",phone:"0422 333 444",email:"sarah@email.com",suburb:"Morley",address:"18 Rudloc Rd",size:"4m³",status:"overdue",daysOut:9,lat:-31.888,lng:115.900,waste:"Green Waste",price:420,paid:false,payMethod:"",deliveryDate:makeDate(9),notes:[{date:makeDate(8),text:"Customer requested extra week"}],checklist:{delivered:true,positionConfirmed:true,conditionNoted:true,pickupBooked:false},invoiceSent:true,invoiceNum:"INV-002",photos:[],signature:null,onMyWaySent:true,reminderSent:true},
  {id:"B003",customer:"Dave Nguyen",phone:"0433 444 555",email:"dave@email.com",suburb:"Canning Vale",address:"5 Ranford Rd",size:"8m³",status:"pickup",daysOut:7,lat:-32.024,lng:115.930,waste:"Concrete",price:670,paid:true,payMethod:"bank",deliveryDate:makeDate(7),notes:[],checklist:{delivered:true,positionConfirmed:true,conditionNoted:true,pickupBooked:true},invoiceSent:true,invoiceNum:"INV-003",photos:["📸 Delivery photo — bin placed driveway left"],signature:"Dave Nguyen",onMyWaySent:true,reminderSent:false},
  {id:"B004",customer:"Lisa Park",phone:"0444 555 666",email:"lisa@email.com",suburb:"Joondalup",address:"77 Shenton Ave",size:"6m³",status:"active",daysOut:1,lat:-31.745,lng:115.766,waste:"General",price:570,paid:false,payMethod:"",deliveryDate:makeDate(1),notes:[],checklist:{delivered:true,positionConfirmed:false,conditionNoted:false,pickupBooked:false},invoiceSent:false,invoiceNum:"INV-004",photos:[],signature:null,onMyWaySent:false,reminderSent:false},
  {id:"B005",customer:"Tom Walsh",phone:"0455 666 777",email:"tom@email.com",suburb:"Fremantle",address:"12 Marine Tce",size:"4m³",status:"active",daysOut:5,lat:-32.055,lng:115.748,waste:"Green Waste",price:420,paid:true,payMethod:"cash",deliveryDate:makeDate(5),notes:[{date:makeDate(4),text:"Easy access, no obstacles"}],checklist:{delivered:true,positionConfirmed:true,conditionNoted:true,pickupBooked:false},invoiceSent:true,invoiceNum:"INV-005",photos:["📸 Before photo — bin empty"],signature:"Tom Walsh",onMyWaySent:true,reminderSent:false},
  {id:"B006",customer:"Amy Roberts",phone:"0466 777 888",email:"amy@email.com",suburb:"Midland",address:"33 Old Great Northern",size:"8m³",status:"overdue",daysOut:11,lat:-31.889,lng:116.007,waste:"Mixed Reno",price:670,paid:false,payMethod:"",deliveryDate:makeDate(11),notes:[{date:makeDate(10),text:"Left voicemail about pickup"}],checklist:{delivered:true,positionConfirmed:true,conditionNoted:true,pickupBooked:false},invoiceSent:true,invoiceNum:"INV-006",photos:[],signature:null,onMyWaySent:false,reminderSent:true},
  {id:"B007",customer:"Chris Bell",phone:"0477 888 999",email:"chris@email.com",suburb:"Rockingham",address:"9 Dixon Rd",size:"6m³",status:"pickup",daysOut:7,lat:-32.278,lng:115.729,waste:"Timber",price:570,paid:true,payMethod:"card",deliveryDate:makeDate(7),notes:[],checklist:{delivered:true,positionConfirmed:true,conditionNoted:true,pickupBooked:true},invoiceSent:true,invoiceNum:"INV-007",photos:["📸 Delivery — roadside placement"],signature:"Chris Bell",onMyWaySent:true,reminderSent:false},
];

const BIN_OPTIONS=[{size:"4m³",price:420,desc:"Small cleanouts, garden waste"},{size:"6m³",price:570,desc:"Medium renos, house cleanouts"},{size:"8m³",price:670,desc:"Large renos, construction waste"}];
const WASTE_TYPES=["General Waste","Green Waste","Concrete / Bricks","Soil","Mixed Renovation","Timber","Other"];
const SUBURBS=["Armadale","Bayswater","Belmont","Canning Vale","Claremont","Cottesloe","Fremantle","Gosnells","Joondalup","Karrinyup","Midland","Morley","Northbridge","Rockingham","Scarborough","Subiaco","Victoria Park","Wanneroo","Other"];
const DRIVERS=[{id:"D1",name:"Reece",role:"Owner",lat:-31.960,lng:115.867,status:"available",jobs:2},{id:"D2",name:"Jake",role:"Driver",lat:-31.920,lng:115.890,status:"on-job",jobs:3}];
const STATUS_CFG={active:{label:"Active",dot:"#2563eb",badge:C.blueSoft,text:"#1d4ed8"},pickup:{label:"Pickup Due",dot:"#d97706",badge:C.amberSoft,text:C.amber},overdue:{label:"Overdue",dot:"#dc2626",badge:C.redSoft,text:C.red},completed:{label:"Completed",dot:"#16a34a",badge:C.greenSoft,text:C.green}};

// ── STYLES ────────────────────────────────────────────────────────────────────
const g = {
  app:{fontFamily:F,background:C.bg,minHeight:"100vh",color:C.text,maxWidth:430,margin:"0 auto",paddingBottom:72},
  hdr:{background:C.white,borderBottom:`1px solid ${C.border}`,padding:"13px 18px",display:"flex",alignItems:"center",justifyContent:"space-between",position:"sticky",top:0,zIndex:50,boxShadow:"0 1px 3px rgba(0,0,0,0.05)"},
  card:{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,margin:"0 16px 10px",overflow:"hidden",boxShadow:"0 1px 2px rgba(0,0,0,0.04)"},
  row:{padding:"13px 16px",borderBottom:`1px solid ${C.border}`,display:"flex",alignItems:"center",gap:12,cursor:"pointer"},
  btn:{background:C.blue,color:"white",border:"none",borderRadius:10,padding:"13px 16px",fontSize:14,fontWeight:700,cursor:"pointer",width:"100%",fontFamily:F},
  btnSoft:{background:C.bg,color:C.slate,border:`1px solid ${C.border}`,borderRadius:10,padding:"12px 16px",fontSize:14,fontWeight:700,cursor:"pointer",width:"100%",fontFamily:F},
  btnGreen:{background:C.greenSoft,color:C.green,border:`1px solid ${C.greenBorder}`,borderRadius:10,padding:"12px 16px",fontSize:14,fontWeight:700,cursor:"pointer",width:"100%",fontFamily:F},
  btnAmber:{background:C.amberSoft,color:C.amber,border:`1px solid ${C.amberBorder}`,borderRadius:10,padding:"12px 16px",fontSize:14,fontWeight:700,cursor:"pointer",width:"100%",fontFamily:F},
  input:{background:C.white,border:`1px solid ${C.border}`,borderRadius:10,color:C.text,padding:"12px 14px",fontSize:14,width:"100%",fontFamily:F,outline:"none",boxSizing:"border-box"},
  label:{fontSize:11,fontWeight:700,color:C.slate,display:"block",marginBottom:5},
  fg:{marginBottom:14},
  badge:st=>({background:STATUS_CFG[st]?.badge||C.bg,color:STATUS_CFG[st]?.text||C.muted,borderRadius:20,padding:"3px 9px",fontSize:9,fontWeight:700,whiteSpace:"nowrap"}),
  nav:{position:"fixed",bottom:0,left:"50%",transform:"translateX(-50%)",width:"100%",maxWidth:430,background:C.white,borderTop:`1px solid ${C.border}`,display:"flex",zIndex:100,boxShadow:"0 -2px 8px rgba(0,0,0,0.05)"},
  navBtn:a=>({flex:1,padding:"9px 0 6px",background:"none",border:"none",color:a?C.blue:"#94a3b8",fontSize:7.5,fontWeight:700,textTransform:"uppercase",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:2,fontFamily:F,borderTop:a?`2px solid ${C.blue}`:"2px solid transparent"}),
  sLbl:{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,padding:"16px 18px 8px"},
  dRow:{display:"flex",justifyContent:"space-between",padding:"8px 14px",borderBottom:`1px solid ${C.border}`},
  dKey:{fontSize:11,color:C.muted,fontWeight:500},
  dVal:{fontSize:12,fontWeight:700,color:C.text,textAlign:"right",maxWidth:"65%"},
  statGrid:{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,padding:"0 16px 4px"},
  statCard:a=>({background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 12px",boxShadow:"0 1px 2px rgba(0,0,0,0.04)",borderTop:`3px solid ${a}`}),
  statNum:c=>({fontSize:26,fontWeight:800,color:c,lineHeight:1,letterSpacing:-0.5}),
  statLbl:{fontSize:9,color:C.muted,fontWeight:600,letterSpacing:0.8,textTransform:"uppercase",marginTop:4},
};

// ── TOAST ─────────────────────────────────────────────────────────────────────
const Toast = ({msg,onDone}) => {
  useEffect(()=>{const t=setTimeout(onDone,2800);return()=>clearTimeout(t);},[]);
  return <div style={{position:"fixed",top:70,left:"50%",transform:"translateX(-50%)",background:C.text,color:"white",borderRadius:10,padding:"10px 18px",fontSize:13,fontWeight:600,zIndex:9999,whiteSpace:"nowrap",boxShadow:"0 4px 16px rgba(0,0,0,0.2)",maxWidth:"92vw",textAlign:"center"}}>{msg}</div>;
};

const Stars = ({rating,onRate,size=18}) => (
  <div style={{display:"flex",gap:2}}>
    {[1,2,3,4,5].map(n=><span key={n} onClick={()=>onRate&&onRate(n)} style={{fontSize:size,cursor:onRate?"pointer":"default",color:n<=rating?"#f59e0b":"#e2e8f0",lineHeight:1}}>★</span>)}
  </div>
);

const RatingBadge = ({rating}) => {
  const col=rating>=4?C.green:rating>=3?C.amber:C.red;
  const bg=rating>=4?C.greenSoft:rating>=3?C.amberSoft:C.redSoft;
  const br=rating>=4?C.greenBorder:rating>=3?C.amberBorder:C.redBorder;
  return <div style={{background:bg,border:`1px solid ${br}`,borderRadius:8,padding:"3px 8px",display:"flex",alignItems:"center",gap:4}}><span style={{fontSize:12,color:"#f59e0b"}}>★</span><span style={{fontSize:12,fontWeight:800,color:col}}>{rating.toFixed(1)}</span></div>;
};

// ── ① SIGNATURE PAD ───────────────────────────────────────────────────────────
const SignaturePad = ({onSave, onCancel, customerName}) => {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const lastPos = useRef(null);

  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const src = e.touches?.[0] || e;
    return {
      x: (src.clientX - rect.left) * (canvas.width / rect.width),
      y: (src.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    drawing.current = true;
    const canvas = canvasRef.current;
    lastPos.current = getPos(e, canvas);
  };

  const draw = (e) => {
    e.preventDefault();
    if (!drawing.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    lastPos.current = pos;
  };

  const stopDraw = () => { drawing.current = false; };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const save = () => {
    const canvas = canvasRef.current;
    const data = canvas.toDataURL("image/png");
    // Check not blank
    const ctx = canvas.getContext("2d");
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const hasContent = pixels.some((p,i)=>i%4===3&&p>0);
    if (!hasContent) return;
    onSave(data);
  };

  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",zIndex:500,display:"flex",alignItems:"flex-end",justifyContent:"center"}}>
      <div style={{background:C.white,borderRadius:"18px 18px 0 0",width:"100%",maxWidth:430,padding:"20px 18px 32px"}}>
        <div style={{fontSize:17,fontWeight:800,marginBottom:4}}>Customer Signature</div>
        <div style={{fontSize:13,color:C.muted,marginBottom:14}}>Please sign below to confirm bin delivery</div>

        <div style={{background:C.bg,border:`2px solid ${C.border}`,borderRadius:12,overflow:"hidden",marginBottom:12,position:"relative"}}>
          <canvas
            ref={canvasRef}
            width={380}
            height={180}
            style={{display:"block",width:"100%",touchAction:"none",cursor:"crosshair"}}
            onMouseDown={startDraw}
            onMouseMove={draw}
            onMouseUp={stopDraw}
            onMouseLeave={stopDraw}
            onTouchStart={startDraw}
            onTouchMove={draw}
            onTouchEnd={stopDraw}
          />
          <div style={{position:"absolute",bottom:10,left:0,right:0,textAlign:"center",fontSize:11,color:"#cbd5e1",pointerEvents:"none",fontStyle:"italic"}}>Sign here</div>
          <div style={{position:"absolute",bottom:0,left:20,right:20,height:2,background:C.border}}/>
        </div>

        <div style={{fontSize:12,color:C.muted,textAlign:"center",marginBottom:14}}>
          By signing, <strong>{customerName}</strong> confirms the bin has been delivered as agreed.
        </div>

        <div style={{display:"flex",gap:8}}>
          <button onClick={clear} style={{...g.btnSoft,flex:1,padding:"11px"}}>Clear</button>
          <button onClick={onCancel} style={{...g.btnSoft,flex:1,padding:"11px"}}>Cancel</button>
          <button onClick={save} style={{...g.btn,flex:2,padding:"11px"}}>✓ Save Signature</button>
        </div>
      </div>
    </div>
  );
};

// ── ② PHOTO PANEL ─────────────────────────────────────────────────────────────
const PhotoPanel = ({photos, onAddPhoto, onDeletePhoto, jobId, showToast}) => {
  const fileInputRef = useRef(null);
  const [previewing, setPreviewing] = useState(null);

  const handleFile = (e) => {
    const files = Array.from(e.target.files);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const photo = {
          id: Date.now() + Math.random(),
          dataUrl: ev.target.result,
          label: "Job photo",
          time: fmtTime(),
          date: new Date().toLocaleDateString("en-AU",{day:"numeric",month:"short"}),
        };
        onAddPhoto(jobId, photo);
        showToast("📷 Photo saved to job");
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  };

  return (
    <div>
      {/* Full-screen preview */}
      {previewing && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.95)",zIndex:600,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}} onClick={()=>setPreviewing(null)}>
          <img src={previewing.dataUrl} alt="Job photo" style={{maxWidth:"100%",maxHeight:"80vh",borderRadius:8,objectFit:"contain"}}/>
          <div style={{color:"white",fontSize:13,marginTop:12,opacity:0.7}}>{previewing.date} at {previewing.time} · Tap to close</div>
          <button onClick={(e)=>{e.stopPropagation();onDeletePhoto(jobId,previewing.id);setPreviewing(null);showToast("Photo deleted");}} style={{marginTop:16,background:"#7f1d1d",border:"none",color:"white",borderRadius:8,padding:"10px 20px",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:F}}>🗑 Delete Photo</button>
        </div>
      )}

      {/* Camera / file trigger */}
      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" multiple style={{display:"none"}} onChange={handleFile}/>

      <div style={{display:"flex",gap:8,marginBottom:14}}>
        <button onClick={()=>fileInputRef.current?.click()} style={{...g.btn,flex:1}}>
          📷 Take Photo
        </button>
        <button onClick={()=>{ fileInputRef.current.removeAttribute("capture"); fileInputRef.current?.click(); fileInputRef.current.setAttribute("capture","environment"); }} style={{...g.btnSoft,flex:1}}>
          🖼 Choose from Library
        </button>
      </div>

      {photos.length === 0 ? (
        <div style={{background:C.white,border:`2px dashed ${C.border}`,borderRadius:12,padding:"32px 20px",textAlign:"center"}}>
          <div style={{fontSize:32,marginBottom:8}}>📷</div>
          <div style={{fontSize:14,fontWeight:700,color:C.slate,marginBottom:4}}>No photos yet</div>
          <div style={{fontSize:12,color:C.muted}}>Take a photo of the bin placement on delivery and collection as proof</div>
        </div>
      ) : (
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          {photos.map(p=>(
            <div key={p.id} onClick={()=>setPreviewing(p)} style={{borderRadius:10,overflow:"hidden",border:`1px solid ${C.border}`,cursor:"pointer",position:"relative",aspectRatio:"4/3",background:C.bg}}>
              {typeof p.dataUrl === "string" && p.dataUrl.startsWith("data:") ? (
                <img src={p.dataUrl} alt="Job" style={{width:"100%",height:"100%",objectFit:"cover"}}/>
              ) : (
                <div style={{width:"100%",height:"100%",display:"flex",alignItems:"center",justifyContent:"center",background:C.bg,flexDirection:"column",gap:4}}>
                  <div style={{fontSize:28}}>📸</div>
                  <div style={{fontSize:10,color:C.muted,textAlign:"center",padding:"0 8px"}}>{p.dataUrl||p.label}</div>
                </div>
              )}
              <div style={{position:"absolute",bottom:0,left:0,right:0,background:"rgba(0,0,0,0.55)",padding:"4px 7px"}}>
                <div style={{fontSize:9,color:"white",fontWeight:600}}>{p.date} {p.time}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ── ③ SMS PANEL (On My Way + Automated Reminders) ──────────────────────────────
const SmsPanel = ({bin, onUpdate, showToast}) => {
  const [eta, setEta] = useState("20");

  const onMyWayMsg = `Hi ${bin.customer}, this is Reece from Rapid Skips. I'm on my way to ${bin.address}, ${bin.suburb} — ETA approx ${eta} minutes. Call me on 0402 742 445 if needed. 🚛`;
  const overdueMsg = `Hi ${bin.customer}, your Rapid Skips bin at ${bin.address} has been out for ${bin.daysOut} days (7-day hire). Please call 0402 742 445 to arrange pickup or extend. Additional charges may apply.`;
  const pickupMsg = `Hi ${bin.customer}, your Rapid Skips bin at ${bin.address} is due for pickup today. We'll be there shortly — please ensure access is clear. Call 0402 742 445 if needed.`;
  const paymentMsg = `Hi ${bin.customer}, invoice ${bin.invoiceNum} for $${Math.round(bin.price*1.1)} is outstanding. Please pay: BSB 066-000, Acc 1234 5678, Rapid Skips. Call 0402 742 445. Thank you!`;
  const deliveryMsg = `Hi ${bin.customer}, your ${bin.size} Rapid Skips bin has been delivered to ${bin.address}. Your 7-day hire starts today. Call 0402 742 445 with any questions!`;
  const bookingMsg = `Hi ${bin.customer}, thanks for booking with Rapid Skips! Your ${bin.size} bin is booked for ${fmtDate(bin.deliveryDate)} at ${bin.address}. We'll be in touch. — 0402 742 445`;

  const sendSms = (msg, field, label) => {
    window.location.href = `sms:${bin.phone}?body=${encodeURIComponent(msg)}`;
    if (field) { onUpdate(bin.id,{[field]:true}); }
    showToast(`💬 Opening SMS — ${label}`);
  };

  return (
    <div>
      {/* On My Way — hero feature */}
      <div style={{background:"linear-gradient(135deg,#1e3a8a,#2563eb)",borderRadius:14,padding:"18px 16px",marginBottom:14}}>
        <div style={{fontSize:16,fontWeight:800,color:"white",marginBottom:4}}>🚛 On My Way SMS</div>
        <div style={{fontSize:12,color:"rgba(255,255,255,0.75)",marginBottom:14}}>Send your ETA to the customer before you arrive</div>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
          <div style={{fontSize:13,color:"rgba(255,255,255,0.85)",fontWeight:600,flexShrink:0}}>ETA:</div>
          <select value={eta} onChange={e=>setEta(e.target.value)} style={{background:"rgba(255,255,255,0.15)",border:"1px solid rgba(255,255,255,0.3)",borderRadius:8,color:"white",padding:"8px 12px",fontSize:14,fontWeight:700,fontFamily:F,outline:"none",flex:1}}>
            {["5","10","15","20","30","45","60"].map(m=><option key={m} value={m} style={{color:C.text,background:C.white}}>{m} minutes</option>)}
          </select>
        </div>
        <div style={{background:"rgba(255,255,255,0.1)",borderRadius:8,padding:"10px 12px",marginBottom:12,fontSize:12,color:"rgba(255,255,255,0.85)",lineHeight:1.5,fontStyle:"italic"}}>
          "{onMyWayMsg.substring(0,100)}..."
        </div>
        <button onClick={()=>sendSms(onMyWayMsg,"onMyWaySent","On My Way sent")} style={{background:bin.onMyWaySent?"rgba(255,255,255,0.2)":"white",border:"none",borderRadius:10,padding:"13px",width:"100%",fontSize:14,fontWeight:800,color:bin.onMyWaySent?"rgba(255,255,255,0.7)":C.blue,cursor:"pointer",fontFamily:F}}>
          {bin.onMyWaySent?"✓ Already Sent — Send Again":"📱 Send On My Way SMS"}
        </button>
      </div>

      {/* Automated reminder status */}
      <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 16px",marginBottom:14,boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
        <div style={{fontSize:13,fontWeight:800,marginBottom:10}}>Automated Alerts Status</div>
        {[
          {label:"Booking Confirmation",sent:true,icon:"📅"},
          {label:"On My Way",sent:bin.onMyWaySent,icon:"🚛"},
          {label:"Delivery Confirmation",sent:bin.checklist?.delivered,icon:"✅"},
          {label:"Overdue Reminder (Day 8+)",sent:bin.reminderSent,icon:"⏰"},
        ].map(({label,sent,icon})=>(
          <div key={label} style={{display:"flex",alignItems:"center",gap:10,padding:"7px 0",borderBottom:`1px solid ${C.border}`}}>
            <span style={{fontSize:16}}>{icon}</span>
            <div style={{flex:1,fontSize:13,fontWeight:600,color:C.text}}>{label}</div>
            <span style={{background:sent?C.greenSoft:C.bg,color:sent?C.green:C.muted,border:`1px solid ${sent?C.greenBorder:C.border}`,borderRadius:20,padding:"2px 9px",fontSize:10,fontWeight:700}}>{sent?"Sent":"Pending"}</span>
          </div>
        ))}
      </div>

      {/* SMS Templates */}
      <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:10}}>All SMS Templates</div>
      {[
        {label:"Booking Confirmation",msg:bookingMsg,icon:"📅",field:null},
        {label:"Delivery Confirmation",msg:deliveryMsg,icon:"✅",field:null},
        {label:"Pickup Today",msg:pickupMsg,icon:"🚛",field:null},
        {label:"Overdue Reminder",msg:overdueMsg,icon:"⏰",field:"reminderSent"},
        {label:"Payment Request",msg:paymentMsg,icon:"💰",field:null},
      ].map(({label,msg,icon,field})=>(
        <div key={label} style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:11,padding:"12px 14px",marginBottom:8,boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
            <div style={{fontSize:13,fontWeight:700,color:C.text}}>{icon} {label}</div>
            <button onClick={()=>sendSms(msg,field,label)} style={{background:C.blue,border:"none",borderRadius:7,padding:"5px 12px",fontSize:11,fontWeight:700,color:"white",cursor:"pointer",fontFamily:F,flexShrink:0}}>Send</button>
          </div>
          <div style={{fontSize:11,color:C.muted,lineHeight:1.5}}>{msg.substring(0,90)}...</div>
        </div>
      ))}
    </div>
  );
};

// ── JOB DETAIL (full, with new Photo/Signature/SMS tabs) ──────────────────────
const JobDetail = ({bin,onBack,onUpdate,onOpenInvoice,showToast,ratings,onUpdateRating,onAddPhoto,onDeletePhoto,onExtend}) => {
  const [tab,setTab] = useState("details");
  const [noteText,setNoteText] = useState("");
  const [showSigPad,setShowSigPad] = useState(false);
  const cfg = STATUS_CFG[bin.status];
  const r = ratings[bin.customer]||{rating:0,tags:[],note:""};

  const addNote=()=>{if(!noteText.trim())return;onUpdate(bin.id,{notes:[...bin.notes,{date:new Date().toISOString().split("T")[0],text:noteText.trim()}]});setNoteText("");showToast("✓ Note added");};
  const toggleCheck=key=>{onUpdate(bin.id,{checklist:{...bin.checklist,[key]:!bin.checklist[key]}});showToast(bin.checklist[key]?"Task unchecked":"✓ Task completed");};
  const markPaid=method=>{onUpdate(bin.id,{paid:true,payMethod:method,invoiceSent:true});showToast(`✓ Paid — ${method}`);};
  const updateStatus=s=>{onUpdate(bin.id,{status:s});showToast(`✓ Status: ${STATUS_CFG[s].label}`);};
  const saveSignature=dataUrl=>{onUpdate(bin.id,{signature:dataUrl,notes:[...bin.notes,{date:new Date().toISOString().split("T")[0],text:`✍ Signature captured — ${bin.customer} signed off on delivery`}]});setShowSigPad(false);showToast("✍ Signature saved to job");};
  const isBurnList = r.tags?.includes("Burn List");

  const TABS = [
    {id:"details",label:"Details"},
    {id:"photos",label:`📷 ${bin.photos?.length>0?`(${bin.photos.length})`:"Photos"}`},
    {id:"signature",label:"✍ Sign"},
    {id:"sms",label:"💬 SMS"},
    {id:"invoice",label:"Invoice"},
    {id:"extend",label:"⏱ Extend"},
  ];

  return (
    <div>
      {showSigPad && <SignaturePad onSave={saveSignature} onCancel={()=>setShowSigPad(false)} customerName={bin.customer}/>}

      {/* Header */}
      <div style={{background:C.white,borderBottom:`1px solid ${C.border}`,padding:"12px 18px"}}>
        <button onClick={onBack} style={{background:"none",border:"none",color:C.blue,fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:F,padding:0,marginBottom:10}}>← Back</button>

        {/* Burn List warning */}
        {isBurnList && (
          <div style={{background:"#1f0000",border:"1px solid #7f1d1d",borderRadius:10,padding:"8px 12px",marginBottom:10,display:"flex",alignItems:"center",gap:8}}>
            <span style={{fontSize:18}}>🚫</span>
            <div><div style={{fontSize:13,fontWeight:800,color:"#ef4444"}}>BURN LIST — Do Not Service</div><div style={{fontSize:11,color:"#fca5a5",marginTop:1}}>{r.note||"This customer is flagged as problematic."}</div></div>
          </div>
        )}

        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
          <div>
            <div style={{fontSize:20,fontWeight:800,letterSpacing:-0.3,display:"flex",alignItems:"center",gap:8}}>
              {bin.customer}
              {r.rating>0&&<RatingBadge rating={r.rating}/>}
            </div>
            <div style={{fontSize:12,color:C.muted,marginTop:2}}>{bin.address}, {bin.suburb} · {bin.invoiceNum}</div>
            {r.tags?.filter(t=>t!=="Burn List").slice(0,3).map(tag=>{const tc=TAG_COLOR[tag]||{bg:C.bg,text:C.muted,border:C.border};return<span key={tag} style={{display:"inline-block",background:tc.bg,color:tc.text,borderRadius:4,padding:"1px 7px",fontSize:9,fontWeight:700,marginRight:4,marginTop:4}}>{tag}</span>;})}
          </div>
          <span style={{...g.badge(bin.status),fontSize:10,padding:"4px 10px"}}>{cfg.label}</span>
        </div>

        {/* Quick action bar */}
        <div style={{display:"flex",gap:7,marginTop:12}}>
          <a href={`tel:${bin.phone}`} style={{flex:1,background:C.bg,border:`1px solid ${C.border}`,borderRadius:8,padding:"9px 0",fontSize:11,fontWeight:700,color:C.slate,textAlign:"center",textDecoration:"none",fontFamily:F}}>📞 Call</a>
          {/* On My Way quick button */}
          <a href={`sms:${bin.phone}?body=${encodeURIComponent(`Hi ${bin.customer}, Reece from Rapid Skips is on his way to you — ETA approx 20 mins. Call 0402 742 445 if needed. 🚛`)}`}
             onClick={()=>onUpdate(bin.id,{onMyWaySent:true})}
             style={{flex:2,background:C.amberSoft,border:`1px solid ${C.amberBorder}`,borderRadius:8,padding:"9px 0",fontSize:11,fontWeight:700,color:C.amber,textAlign:"center",textDecoration:"none",fontFamily:F}}>
            🚛 On My Way
          </a>
          <button onClick={onOpenInvoice} style={{flex:1,background:C.blue,border:"none",borderRadius:8,padding:"9px 0",fontSize:11,fontWeight:700,color:"white",cursor:"pointer",fontFamily:F}}>🧾 Invoice</button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{background:C.white,borderBottom:`1px solid ${C.border}`,display:"flex",overflowX:"auto"}}>
        {TABS.map(t=>(
          <button key={t.id} onClick={()=>setTab(t.id)} style={{flexShrink:0,padding:"10px 10px",background:"none",border:"none",borderBottom:tab===t.id?`2px solid ${C.blue}`:"2px solid transparent",color:tab===t.id?C.blue:C.muted,fontSize:10,fontWeight:700,cursor:"pointer",fontFamily:F,whiteSpace:"nowrap"}}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── DETAILS TAB ── */}
      {tab==="details"&&(
        <div style={{padding:"0 16px"}}>
          <div style={g.sLbl}>Job Info</div>
          <div style={g.card}>
            {[["Job ID",bin.id],["Bin Size",bin.size],["Waste Type",bin.waste],["Delivery",fmtDate(bin.deliveryDate)],["Days Out",`Day ${bin.daysOut} of 7`],["Phone",bin.phone],["Hire Price",`$${bin.price} + GST`]].map(([k,v])=>(
              <div key={k} style={g.dRow}><span style={g.dKey}>{k}</span><span style={g.dVal}>{v}</span></div>
            ))}
          </div>
          <div style={g.sLbl}>Payment</div>
          {bin.paid?(
            <div style={{background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:11,padding:"13px 16px",marginBottom:12,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <div><div style={{fontSize:15,fontWeight:700,color:C.green}}>✓ Payment Received</div><div style={{fontSize:12,color:C.green,marginTop:2,textTransform:"capitalize"}}>${bin.price} via {bin.payMethod}</div></div>
              <button onClick={()=>{onUpdate(bin.id,{paid:false,payMethod:""});showToast("Payment undone");}} style={{background:"none",border:`1px solid ${C.greenBorder}`,borderRadius:7,padding:"5px 10px",fontSize:11,color:C.muted,cursor:"pointer",fontFamily:F}}>Undo</button>
            </div>
          ):(
            <div style={{background:C.redSoft,border:`1px solid ${C.redBorder}`,borderRadius:11,padding:"13px 16px",marginBottom:12}}>
              <div style={{fontSize:14,fontWeight:700,color:C.red,marginBottom:10}}>⚠ ${Math.round(bin.price*1.1)} outstanding (inc GST)</div>
              <div style={{fontSize:11,color:C.muted,marginBottom:8,fontWeight:600}}>Mark as paid via:</div>
              <div style={{display:"flex",gap:8}}>{["Cash","Card","Bank"].map(m=><button key={m} onClick={()=>markPaid(m.toLowerCase())} style={{flex:1,background:C.white,border:`1px solid ${C.border}`,borderRadius:8,padding:"10px 0",fontSize:13,fontWeight:700,color:C.slate,cursor:"pointer",fontFamily:F}}>{m}</button>)}</div>
            </div>
          )}
          <div style={g.sLbl}>Update Status</div>
          <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
            {(bin.status==="active"||bin.status==="overdue")&&<button onClick={()=>updateStatus("pickup")} style={g.btnAmber}>🚛 Mark as Ready for Pickup</button>}
            {bin.status==="pickup"&&<button onClick={()=>updateStatus("active")} style={g.btnSoft}>← Back to Active</button>}
            {bin.status!=="completed"&&<button onClick={()=>updateStatus("completed")} style={g.btnGreen}>✓ Mark as Collected / Complete</button>}
            {bin.status==="completed"&&<div style={{background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:10,padding:"12px",textAlign:"center",color:C.green,fontSize:14,fontWeight:700}}>✓ Job Completed</div>}
          </div>
          {/* Notes */}
          <div style={g.sLbl}>Notes</div>
          {bin.notes.map((n,i)=><div key={i} style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:10,padding:"10px 14px",marginBottom:7,boxShadow:"0 1px 2px rgba(0,0,0,0.03)"}}><div style={{fontSize:10,color:C.muted,marginBottom:3}}>{fmtDate(n.date)}</div><div style={{fontSize:13,lineHeight:1.5}}>{n.text}</div></div>)}
          <textarea style={{...g.input,minHeight:65,resize:"vertical",marginBottom:8}} value={noteText} onChange={e=>setNoteText(e.target.value)} placeholder="Add a note..."/>
          <button style={{...g.btn,marginBottom:16,opacity:noteText.trim()?1:0.4}} disabled={!noteText.trim()} onClick={addNote}>Add Note</button>
          {/* Checklist */}
          <div style={g.sLbl}>Tasks</div>
          {[{key:"delivered",label:"Bin delivered",sub:"Placement confirmed"},{key:"positionConfirmed",label:"Position confirmed",sub:"Customer approved"},{key:"conditionNoted",label:"Condition noted",sub:"Damage recorded"},{key:"pickupBooked",label:"Pickup scheduled",sub:"Date confirmed"}].map(({key,label,sub})=>(
            <div key={key} onClick={()=>toggleCheck(key)} style={{background:C.white,border:`2px solid ${bin.checklist[key]?C.blueTint:C.border}`,borderRadius:10,padding:"11px 14px",marginBottom:8,display:"flex",alignItems:"center",gap:10,cursor:"pointer",boxShadow:"0 1px 2px rgba(0,0,0,0.03)"}}>
              <div style={{width:24,height:24,borderRadius:6,background:bin.checklist[key]?C.blue:C.bg,border:`2px solid ${bin.checklist[key]?C.blue:C.border}`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>{bin.checklist[key]&&<span style={{color:"white",fontSize:12,fontWeight:800}}>✓</span>}</div>
              <div><div style={{fontSize:13,fontWeight:700,color:bin.checklist[key]?C.muted:C.text,textDecoration:bin.checklist[key]?"line-through":"none"}}>{label}</div><div style={{fontSize:11,color:C.muted,marginTop:1}}>{sub}</div></div>
            </div>
          ))}
        </div>
      )}

      {/* ── PHOTOS TAB ── */}
      {tab==="photos"&&(
        <div style={{padding:"14px 16px 0"}}>
          <div style={{fontSize:14,color:C.muted,marginBottom:14,lineHeight:1.6}}>
            Take photos of the bin on <strong>delivery</strong> and <strong>pickup</strong> as proof. Tap any photo to view full size or delete.
          </div>
          <PhotoPanel photos={bin.photos||[]} onAddPhoto={onAddPhoto} onDeletePhoto={onDeletePhoto} jobId={bin.id} showToast={showToast}/>
        </div>
      )}

      {/* ── SIGNATURE TAB ── */}
      {tab==="signature"&&(
        <div style={{padding:"14px 16px 0"}}>
          {bin.signature ? (
            <div>
              <div style={{background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:12,padding:"14px 16px",marginBottom:14,display:"flex",alignItems:"center",gap:10}}>
                <span style={{fontSize:24}}>✍</span>
                <div>
                  <div style={{fontSize:15,fontWeight:700,color:C.green}}>Signature Captured</div>
                  <div style={{fontSize:12,color:C.green,marginTop:2}}>Signed by {bin.customer}</div>
                </div>
              </div>
              {typeof bin.signature === "string" && bin.signature.startsWith("data:") ? (
                <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:12,marginBottom:14}}>
                  <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:8}}>Signature</div>
                  <img src={bin.signature} alt="Customer signature" style={{width:"100%",maxHeight:160,objectFit:"contain",borderRadius:6,background:C.bg}}/>
                </div>
              ) : (
                <div style={{background:C.bg,border:`1px solid ${C.border}`,borderRadius:12,padding:"20px",textAlign:"center",marginBottom:14}}>
                  <div style={{fontSize:28,marginBottom:6}}>✍</div>
                  <div style={{fontSize:13,color:C.muted}}>Signature on file — {bin.signature}</div>
                </div>
              )}
              <button onClick={()=>setShowSigPad(true)} style={g.btnSoft}>Capture New Signature</button>
            </div>
          ) : (
            <div>
              <div style={{background:C.white,border:`2px dashed ${C.border}`,borderRadius:12,padding:"32px 20px",textAlign:"center",marginBottom:16}}>
                <div style={{fontSize:40,marginBottom:10}}>✍</div>
                <div style={{fontSize:16,fontWeight:700,color:C.slate,marginBottom:6}}>No Signature Yet</div>
                <div style={{fontSize:13,color:C.muted,lineHeight:1.6}}>Get {bin.customer} to sign on your phone to confirm the bin has been delivered and they're happy with the placement.</div>
              </div>
              <div style={{background:C.amberSoft,border:`1px solid ${C.amberBorder}`,borderRadius:10,padding:"10px 14px",marginBottom:14}}>
                <div style={{fontSize:12,color:C.amber,fontWeight:600,lineHeight:1.5}}>💡 Tip: Always get a signature on delivery. It protects you if a customer later disputes bin damage or placement.</div>
              </div>
              <button onClick={()=>setShowSigPad(true)} style={g.btn}>✍ Get Customer Signature Now</button>
            </div>
          )}
        </div>
      )}

      {/* ── SMS TAB ── */}
      {tab==="sms"&&(
        <div style={{padding:"14px 16px 0"}}>
          <SmsPanel bin={bin} onUpdate={onUpdate} showToast={showToast}/>
        </div>
      )}

      {/* ── INVOICE TAB ── */}
      {tab==="invoice"&&(
        <div style={{padding:"12px 16px"}}>
          <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:14,marginBottom:12,boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
              <div style={{fontSize:16,fontWeight:800}}>{bin.invoiceNum}</div>
              <span style={{background:bin.paid?C.greenSoft:C.redSoft,color:bin.paid?C.green:C.red,borderRadius:20,padding:"3px 10px",fontSize:10,fontWeight:700}}>{bin.paid?"PAID":"UNPAID"}</span>
            </div>
            {[["Customer",bin.customer],["Service",`${bin.size} Skip — ${bin.suburb}`],["Total",`$${Math.round(bin.price*1.1)} inc GST`],["Sent",bin.invoiceSent?"✓ Yes":"Not yet"]].map(([k,v])=>(
              <div key={k} style={g.dRow}><span style={g.dKey}>{k}</span><span style={{...g.dVal,color:k==="Total"?C.blue:C.text}}>{v}</span></div>
            ))}
          </div>
          <button onClick={onOpenInvoice} style={g.btn}>View Full Invoice</button>
          <div style={{display:"flex",gap:8,marginTop:8}}>
            <button onClick={()=>{onUpdate(bin.id,{invoiceSent:true});showToast("✓ Invoice marked sent");}} style={g.btnSoft}>📤 Mark Sent</button>
            <a href={`sms:${bin.phone}?body=${encodeURIComponent(`Hi ${bin.customer}, invoice ${bin.invoiceNum} for $${Math.round(bin.price*1.1)} ready. Pay: BSB 066-000, Acc 1234 5678. — Rapid Skips`)}`} style={{...g.btnSoft,textDecoration:"none",textAlign:"center",display:"flex",alignItems:"center",justifyContent:"center",flex:1}}>📱 SMS</a>
          </div>
          {!bin.paid&&<div style={{marginTop:12}}><div style={{fontSize:11,color:C.muted,fontWeight:600,marginBottom:8}}>Record payment:</div><div style={{display:"flex",gap:8}}>{["Cash","Card","Bank"].map(m=><button key={m} onClick={()=>markPaid(m.toLowerCase())} style={{flex:1,background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:9,padding:"11px 0",fontSize:13,fontWeight:700,color:C.green,cursor:"pointer",fontFamily:F}}>{m}</button>)}</div></div>}
        </div>
      )}

      {/* ── EXTEND TAB ── */}
      {tab==="extend"&&(
        <ExtendHirePanel bin={bin} onExtend={onExtend} showToast={showToast}/>
      )}
    </div>
  );
};

// ── INVOICE VIEW ──────────────────────────────────────────────────────────────
const InvoiceView = ({bin,onBack,onMarkPaid,showToast}) => {
  const gst=Math.round(bin.price*0.1),total=bin.price+gst;
  const today=new Date().toLocaleDateString("en-AU",{day:"numeric",month:"long",year:"numeric"});
  const due=new Date(Date.now()+14*86400000).toLocaleDateString("en-AU",{day:"numeric",month:"long",year:"numeric"});
  const txt=`INVOICE ${bin.invoiceNum}\nRapid Skips — 0402 742 445\nBill To: ${bin.customer}, ${bin.address}, ${bin.suburb}\n\n${bin.size} Skip Bin Hire — $${bin.price}\nGST: $${gst}\nTOTAL: $${total}\n\nBSB 066-000 | Acc 1234 5678 | Rapid Skips`;
  const sms=`Hi ${bin.customer}, invoice ${bin.invoiceNum} from Rapid Skips for $${total} (inc GST). ${bin.paid?"✓ PAID — thank you!":"Pay: BSB 066-000, Acc 1234 5678. Call 0402 742 445."}`;
  return (
    <div>
      <div style={{padding:"13px 18px 0",display:"flex",alignItems:"center",gap:10}}>
        <button onClick={onBack} style={{background:"none",border:"none",color:C.blue,fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:F,padding:0}}>← Back</button>
        <span style={{fontSize:16,fontWeight:800}}>{bin.invoiceNum}</span>
        {bin.signature&&<span style={{background:C.greenSoft,color:C.green,border:`1px solid ${C.greenBorder}`,borderRadius:20,padding:"2px 8px",fontSize:10,fontWeight:700}}>✍ Signed</span>}
      </div>
      <div style={{margin:"12px 16px",background:C.white,border:`1px solid ${C.border}`,borderRadius:14,overflow:"hidden",boxShadow:"0 2px 8px rgba(0,0,0,0.06)"}}>
        <div style={{background:C.blue,padding:"18px 20px",display:"flex",justifyContent:"space-between"}}>
          <div><div style={{fontSize:22,fontWeight:800,color:"white"}}>INVOICE</div><div style={{fontSize:12,color:"rgba(255,255,255,0.7)",marginTop:2}}>{bin.invoiceNum}</div></div>
          <div style={{textAlign:"right"}}><div style={{fontSize:14,fontWeight:700,color:"white"}}>Rapid Skips</div><div style={{fontSize:11,color:"rgba(255,255,255,0.7)"}}>0402 742 445</div><div style={{fontSize:11,color:"rgba(255,255,255,0.7)"}}>info@rapidskips.au</div></div>
        </div>
        <div style={{padding:"16px 20px"}}>
          <div style={{marginBottom:14}}><div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:5}}>Bill To</div><div style={{fontSize:15,fontWeight:700}}>{bin.customer}</div><div style={{fontSize:12,color:C.muted,marginTop:2}}>{bin.address}, {bin.suburb}</div><div style={{fontSize:12,color:C.muted}}>{bin.phone}</div></div>
          <div style={{display:"flex",gap:20,marginBottom:14}}>
            <div><div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted}}>Invoice Date</div><div style={{fontSize:13,fontWeight:700,marginTop:3}}>{today}</div></div>
            <div><div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted}}>Due Date</div><div style={{fontSize:13,fontWeight:700,marginTop:3}}>{due}</div></div>
          </div>
          <div style={{background:C.bg,borderRadius:10,overflow:"hidden",marginBottom:12}}>
            <div style={{display:"flex",justifyContent:"space-between",padding:"7px 12px",borderBottom:`1px solid ${C.border}`}}><span style={{fontSize:10,fontWeight:700,textTransform:"uppercase",color:C.muted}}>Description</span><span style={{fontSize:10,fontWeight:700,textTransform:"uppercase",color:C.muted}}>Amount</span></div>
            <div style={{padding:"12px"}}><div style={{display:"flex",justifyContent:"space-between"}}><div><div style={{fontSize:14,fontWeight:700}}>{bin.size} Skip Bin Hire</div><div style={{fontSize:12,color:C.muted,marginTop:2}}>7-day hire · {fmtShort(bin.deliveryDate)} · {bin.suburb}</div><div style={{fontSize:12,color:C.muted}}>Waste: {bin.waste}</div></div><div style={{fontSize:14,fontWeight:700}}>${bin.price.toFixed(2)}</div></div></div>
          </div>
          {[["Subtotal",`$${bin.price.toFixed(2)}`],["GST (10%)",`$${gst.toFixed(2)}`]].map(([k,v])=><div key={k} style={{display:"flex",justifyContent:"space-between",marginBottom:5}}><span style={{fontSize:13,color:C.muted}}>{k}</span><span style={{fontSize:13,fontWeight:600}}>{v}</span></div>)}
          <div style={{display:"flex",justifyContent:"space-between",borderTop:`2px solid ${C.border}`,paddingTop:8,marginBottom:14}}><span style={{fontSize:16,fontWeight:800}}>Total</span><span style={{fontSize:20,fontWeight:800,color:C.blue}}>${total.toFixed(2)}</span></div>
          <div style={{background:bin.paid?C.greenSoft:C.redSoft,border:`1px solid ${bin.paid?C.greenBorder:C.redBorder}`,borderRadius:10,padding:"10px 14px",textAlign:"center",marginBottom:bin.signature?14:0}}><div style={{fontSize:15,fontWeight:800,color:bin.paid?C.green:C.red}}>{bin.paid?`✓ PAID — ${(bin.payMethod||"").toUpperCase()}`:"⚠ PAYMENT OUTSTANDING"}</div></div>
          {/* Signature on invoice */}
          {bin.signature && (
            <div style={{marginTop:14,background:C.bg,borderRadius:10,padding:"12px 14px"}}>
              <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:8}}>Customer Authorisation</div>
              {typeof bin.signature==="string"&&bin.signature.startsWith("data:") ? (
                <img src={bin.signature} alt="Signature" style={{maxHeight:80,width:"auto",borderRadius:4}}/>
              ) : (
                <div style={{fontSize:13,fontWeight:700,color:C.text,fontStyle:"italic"}}>✍ Signed: {bin.signature}</div>
              )}
              <div style={{fontSize:11,color:C.muted,marginTop:4}}>{bin.customer} confirmed delivery</div>
            </div>
          )}
          <div style={{background:C.bg,borderRadius:10,padding:"12px 14px",marginTop:14,marginBottom:4}}>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:8}}>Payment Details</div>
            {[["Bank","Commonwealth Bank"],["Account Name","Rapid Skips"],["BSB","066-000"],["Account No","1234 5678"]].map(([k,v])=><div key={k} style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:12,color:C.muted}}>{k}</span><span style={{fontSize:12,fontWeight:700}}>{v}</span></div>)}
          </div>
        </div>
      </div>
      <div style={{padding:"0 16px 8px",display:"flex",gap:8}}>
        <button onClick={()=>{if(navigator.share){navigator.share({title:`Invoice ${bin.invoiceNum}`,text:txt}).catch(()=>{});}else{navigator.clipboard?.writeText(txt);showToast("📋 Copied");}}} style={{...g.btnSoft,flex:1}}>📤 Share</button>
        <a href={`sms:${bin.phone}?body=${encodeURIComponent(sms)}`} style={{...g.btn,flex:2,textDecoration:"none",textAlign:"center",display:"flex",alignItems:"center",justifyContent:"center"}}>📱 SMS Customer</a>
      </div>
      {!bin.paid&&<div style={{padding:"0 16px 16px"}}><div style={{fontSize:11,color:C.muted,fontWeight:600,marginBottom:8}}>Record payment:</div><div style={{display:"flex",gap:8}}>{["Cash","Card","Bank"].map(m=><button key={m} onClick={()=>{onMarkPaid(bin.id,m.toLowerCase());showToast(`✓ Paid — ${m}`);}} style={{flex:1,background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:9,padding:"11px 0",fontSize:13,fontWeight:700,color:C.green,cursor:"pointer",fontFamily:F}}>{m}</button>)}</div></div>}
    </div>
  );
};

// ── ① EXTEND HIRE PANEL ───────────────────────────────────────────────────────
const ExtendHirePanel = ({bin,onExtend,showToast}) => {
  const [extraDays,setExtraDays] = useState(7);
  const [confirmed,setConfirmed] = useState(false);
  const DAILY = {"4m³":60,"6m³":81,"8m³":96};
  const daily = DAILY[bin.size]||80;
  const extraCost = daily*extraDays;
  const extraGST = Math.round(extraCost*0.1);
  const extraTotal = extraCost+extraGST;
  const newTotal = Math.round((bin.price+extraCost)*1.1);
  const currentPickup = bin.deliveryDate ? new Date(new Date(bin.deliveryDate).getTime()+7*86400000) : new Date();
  const newPickup = new Date(currentPickup.getTime()+extraDays*86400000);
  const fp = d => d.toLocaleDateString("en-AU",{weekday:"short",day:"numeric",month:"short"});
  const smsMsg = `Hi ${bin.customer}, your Rapid Skips bin at ${bin.address} has been extended by ${extraDays} days. New pickup: ${fp(newPickup)}. Extension charge: $${extraTotal} inc GST. — Rapid Skips 0402 742 445`;

  const handleExtend = () => {
    onExtend(bin.id,extraDays,extraCost);
    setConfirmed(true);
    showToast(`✓ Extended ${extraDays} days — $${extraTotal} inc GST added`);
  };

  if(confirmed) return (
    <div style={{padding:"20px 16px"}}>
      <div style={{background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:14,padding:"22px 16px",textAlign:"center",marginBottom:14}}>
        <div style={{fontSize:36,marginBottom:10}}>✓</div>
        <div style={{fontSize:17,fontWeight:800,color:C.green,marginBottom:4}}>Hire Extended!</div>
        <div style={{fontSize:13,color:C.green}}>+{extraDays} days · New pickup {fp(newPickup)}</div>
        <div style={{fontSize:18,fontWeight:800,color:C.green,marginTop:10}}>+${extraTotal} added to invoice</div>
      </div>
      <a href={`sms:${bin.phone}?body=${encodeURIComponent(smsMsg)}`} style={{display:"block",background:C.blue,border:"none",borderRadius:10,padding:"13px",fontSize:14,fontWeight:700,color:"white",textAlign:"center",textDecoration:"none",fontFamily:F,marginBottom:8}}>📱 SMS Customer — Extension Confirmed</a>
      <button onClick={()=>setConfirmed(false)} style={{...g.btnSoft}}>Extend Again</button>
    </div>
  );

  return (
    <div style={{padding:"14px 16px 0"}}>
      {/* Current hire */}
      <div style={{background:C.blueSoft,border:`1px solid ${C.blueTint}`,borderRadius:12,padding:"14px 16px",marginBottom:14}}>
        <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:8}}>Current Hire</div>
        {[["Delivered",bin.deliveryDate?new Date(bin.deliveryDate).toLocaleDateString("en-AU",{day:"numeric",month:"short"}):"—"],["Original pickup",fp(currentPickup)],["Days out",`Day ${bin.daysOut}`]].map(([k,v])=>(
          <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"4px 0"}}><span style={{fontSize:13,color:C.slate}}>{k}</span><span style={{fontSize:13,fontWeight:700,color:k==="Days out"&&bin.daysOut>7?C.red:C.text}}>{v}</span></div>
        ))}
      </div>

      {/* Days selector */}
      <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 16px",marginBottom:14,boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
        <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:12}}>Extend By</div>
        <div style={{display:"flex",gap:8,marginBottom:12}}>
          {[3,7,14,21].map(d=>(
            <button key={d} onClick={()=>setExtraDays(d)} style={{flex:1,background:extraDays===d?C.blue:C.bg,border:`1px solid ${extraDays===d?C.blue:C.border}`,borderRadius:9,padding:"10px 4px",fontSize:13,fontWeight:800,color:extraDays===d?"white":C.muted,cursor:"pointer",fontFamily:F}}>{d}d</button>
          ))}
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <span style={{fontSize:12,color:C.muted}}>Custom:</span>
          <input type="number" min="1" max="60" value={extraDays} onChange={e=>setExtraDays(Math.max(1,parseInt(e.target.value)||1))}
            style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:8,color:C.text,padding:"8px 12px",fontSize:14,fontWeight:700,width:70,fontFamily:F,outline:"none"}}/>
          <span style={{fontSize:12,color:C.muted}}>days</span>
        </div>
      </div>

      {/* Cost breakdown */}
      <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 16px",marginBottom:14,boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
        <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:10}}>Extension Cost</div>
        {[["Daily rate",`$${daily}/day`],["Extra days",`${extraDays} days`],["Extension ex GST",`$${extraCost}`],["GST (10%)",`$${extraGST}`]].map(([k,v])=>(
          <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"6px 0",borderBottom:`1px solid ${C.border}`}}><span style={{fontSize:12,color:C.muted}}>{k}</span><span style={{fontSize:12,fontWeight:700}}>{v}</span></div>
        ))}
        <div style={{display:"flex",justifyContent:"space-between",padding:"10px 0 4px",borderTop:`2px solid ${C.border}`,marginTop:4}}>
          <span style={{fontSize:14,fontWeight:800}}>Extension total</span>
          <span style={{fontSize:18,fontWeight:800,color:C.blue}}>${extraTotal}</span>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",paddingBottom:4}}><span style={{fontSize:12,color:C.muted}}>New invoice total</span><span style={{fontSize:13,fontWeight:700}}>${newTotal} inc GST</span></div>
        <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:12,color:C.muted}}>New pickup date</span><span style={{fontSize:13,fontWeight:700,color:C.green}}>{fp(newPickup)}</span></div>
      </div>

      <button onClick={handleExtend} style={{...g.btn,marginBottom:8}}>✓ Confirm Extension — ${extraTotal} inc GST</button>
      <a href={`sms:${bin.phone}?body=${encodeURIComponent(smsMsg)}`} style={{...g.btnAmber,display:"block",textDecoration:"none",textAlign:"center",fontWeight:700,fontSize:14,padding:"12px",borderRadius:10,fontFamily:F}}>💬 SMS Customer First</a>
    </div>
  );
};

// ── ② REVENUE REPORTS SCREEN ──────────────────────────────────────────────────
const ReportsScreen = ({jobs}) => {
  const [xeroExported,setXeroExported] = useState(false);
  const now = new Date();
  const getWeekStart = d => { const w=new Date(d); w.setHours(0,0,0,0); w.setDate(w.getDate()-w.getDay()+1); return w; };
  const weeks = Array.from({length:8},(_,i)=>{
    const ws=new Date(getWeekStart(now)); ws.setDate(ws.getDate()-i*7);
    const we=new Date(ws); we.setDate(we.getDate()+6);
    const label=i===0?"This week":i===1?"Last week":ws.toLocaleDateString("en-AU",{day:"numeric",month:"short"});
    const wj=jobs.filter(j=>{if(!j.deliveryDate)return false;const d=new Date(j.deliveryDate);return d>=ws&&d<=we;});
    return {label,jobs:wj.length,revenue:wj.reduce((a,b)=>a+b.price,0),paid:wj.filter(j=>j.paid).reduce((a,b)=>a+b.price,0)};
  }).reverse();

  const thisWeek=weeks[weeks.length-1], lastWeek=weeks[weeks.length-2];
  const weekChange=lastWeek.revenue>0?Math.round(((thisWeek.revenue-lastWeek.revenue)/lastWeek.revenue)*100):0;
  const allTime={revenue:jobs.reduce((a,b)=>a+b.price,0),paid:jobs.filter(j=>j.paid).reduce((a,b)=>a+b.price,0),unpaid:jobs.filter(j=>!j.paid&&j.status!=="completed").reduce((a,b)=>a+b.price,0),jobs:jobs.length,completed:jobs.filter(j=>j.status==="completed").length};
  const bySize=["4m³","6m³","8m³"].map((sz,i)=>({size:sz,count:jobs.filter(j=>j.size===sz).length,revenue:jobs.filter(j=>j.size===sz).reduce((a,b)=>a+b.price,0),pct:jobs.length>0?Math.round((jobs.filter(j=>j.size===sz).length/jobs.length)*100):0,col:["#2563eb","#7c3aed","#0891b2"][i]}));
  const maxRev=Math.max(...weeks.map(w=>w.revenue),1);

  const topCustomers = Object.values(jobs.reduce((acc,j)=>{if(!acc[j.customer])acc[j.customer]={name:j.customer,revenue:0,jobs:0};acc[j.customer].revenue+=j.price;acc[j.customer].jobs+=1;return acc;},{})).sort((a,b)=>b.revenue-a.revenue).slice(0,5);

  const exportXero = () => {
    const rows=[["*ContactName","*InvoiceNumber","*InvoiceDate","*DueDate","Description","*UnitAmount","*Quantity","*AccountCode","*TaxType","Status"],...jobs.map(j=>{const invDate=j.deliveryDate||new Date().toISOString().split("T")[0];const dueDate=new Date(new Date(invDate).getTime()+14*86400000).toISOString().split("T")[0];return[j.customer,j.invoiceNum,invDate,dueDate,`${j.size} Skip Bin Hire — ${j.suburb} — ${j.waste}`,j.price,1,"200","GST on Income",j.paid?"PAID":"AUTHORISED"];})];
    const csv=rows.map(r=>r.map(v=>`"${v}"`).join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download=`RapidSkips_Xero_${new Date().toISOString().split("T")[0]}.csv`;a.click();
    URL.revokeObjectURL(url);setXeroExported(true);
  };

  const exportJobsCSV = () => {
    const rows=[["Job ID","Customer","Phone","Suburb","Size","Waste","Delivery","Days Out","Status","Price ex GST","GST","Total inc GST","Paid","Pay Method","Invoice No","Signed","Photos"],...jobs.map(j=>[j.id,j.customer,j.phone,j.suburb,j.size,j.waste,j.deliveryDate,j.daysOut,j.status,j.price,Math.round(j.price*0.1),Math.round(j.price*1.1),j.paid?"Yes":"No",j.payMethod||"",j.invoiceNum,j.signature?"Yes":"No",(j.photos?.length||0)])];
    const csv=rows.map(r=>r.map(v=>`"${v}"`).join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download=`RapidSkips_Jobs_${new Date().toISOString().split("T")[0]}.csv`;a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div style={{padding:"14px 18px 10px"}}><div style={{fontSize:18,fontWeight:800,letterSpacing:-0.3}}>Revenue & Reports</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>Financial overview · Xero export</div></div>

      {/* All-time hero */}
      <div style={{margin:"0 16px 12px",background:C.blue,borderRadius:14,padding:"18px 18px 16px",color:"white"}}>
        <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",opacity:0.65,marginBottom:8}}>All Time Revenue</div>
        <div style={{fontSize:40,fontWeight:800,letterSpacing:-1,lineHeight:1}}>${allTime.revenue.toLocaleString()}<span style={{fontSize:14,opacity:0.55,fontWeight:500}}> ex GST</span></div>
        <div style={{fontSize:12,opacity:0.7,marginTop:6}}>${allTime.paid.toLocaleString()} collected · ${allTime.unpaid.toLocaleString()} outstanding</div>
        <div style={{display:"flex",gap:20,marginTop:14}}>
          {[["Total Jobs",allTime.jobs],["Completed",allTime.completed],["Avg Job",`$${Math.round(allTime.revenue/Math.max(allTime.jobs,1))}`]].map(([l,v])=>(
            <div key={l}><div style={{fontSize:20,fontWeight:800}}>{v}</div><div style={{fontSize:10,opacity:0.6,textTransform:"uppercase",letterSpacing:0.8,marginTop:2}}>{l}</div></div>
          ))}
        </div>
      </div>

      {/* This week vs last week */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,padding:"0 16px 12px"}}>
        <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:14,boxShadow:"0 1px 2px rgba(0,0,0,0.04)",borderTop:"3px solid #2563eb"}}>
          <div style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:6}}>This Week</div>
          <div style={{fontSize:26,fontWeight:800,color:"#2563eb",letterSpacing:-0.5}}>${thisWeek.revenue.toLocaleString()}</div>
          <div style={{fontSize:11,color:C.muted,marginTop:4}}>{thisWeek.jobs} job{thisWeek.jobs!==1?"s":""}</div>
          {weekChange!==0&&<div style={{fontSize:11,fontWeight:700,color:weekChange>0?C.green:C.red,marginTop:4}}>{weekChange>0?"▲":"▼"} {Math.abs(weekChange)}% vs last week</div>}
        </div>
        <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:14,boxShadow:"0 1px 2px rgba(0,0,0,0.04)",borderTop:"3px solid #94a3b8"}}>
          <div style={{fontSize:9,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:6}}>Last Week</div>
          <div style={{fontSize:26,fontWeight:800,color:C.text,letterSpacing:-0.5}}>${lastWeek.revenue.toLocaleString()}</div>
          <div style={{fontSize:11,color:C.muted,marginTop:4}}>{lastWeek.jobs} job{lastWeek.jobs!==1?"s":""}</div>
        </div>
      </div>

      {/* Bar chart — 8 weeks */}
      <div style={{margin:"0 16px 12px",background:C.white,border:`1px solid ${C.border}`,borderRadius:14,padding:"16px",boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
        <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:14}}>Weekly Revenue — 8 Weeks</div>
        <div style={{display:"flex",gap:5,alignItems:"flex-end",height:100}}>
          {weeks.map((w,i)=>{
            const pct=w.revenue/maxRev; const isNow=i===weeks.length-1;
            return (
              <div key={i} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
                <div style={{fontSize:7.5,color:C.muted,fontWeight:600,textAlign:"center"}}>{w.revenue>0?`$${(w.revenue/1000).toFixed(1)}k`:""}</div>
                <div style={{width:"100%",height:Math.max(pct*78,w.revenue>0?4:0),background:isNow?"#2563eb":"#bfdbfe",borderRadius:"3px 3px 0 0"}}/>
                <div style={{fontSize:7,color:isNow?"#2563eb":C.muted,fontWeight:isNow?800:500,textAlign:"center"}}>{w.label.split(" ").slice(0,2).join(" ")}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* By bin size */}
      <div style={{margin:"0 16px 12px",background:C.white,border:`1px solid ${C.border}`,borderRadius:14,overflow:"hidden",boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
        <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,padding:"14px 16px 8px"}}>Revenue by Bin Size</div>
        {bySize.map(({size,count,revenue,pct,col})=>(
          <div key={size} style={{padding:"12px 16px",borderBottom:`1px solid ${C.border}`}}>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
              <div><span style={{fontSize:15,fontWeight:800,color:C.text}}>{size}</span><span style={{fontSize:11,color:C.muted,marginLeft:8}}>{count} hire{count!==1?"s":""}</span></div>
              <div style={{textAlign:"right"}}><div style={{fontSize:14,fontWeight:700,color:col}}>${revenue.toLocaleString()}</div><div style={{fontSize:10,color:C.muted}}>{pct}% of jobs</div></div>
            </div>
            <div style={{background:"#f1f5f9",borderRadius:4,height:7,overflow:"hidden"}}><div style={{background:col,height:"100%",width:`${pct}%`,borderRadius:4}}/></div>
          </div>
        ))}
      </div>

      {/* Payment methods */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,padding:"0 16px 12px"}}>
        {[["Cash",jobs.filter(j=>j.payMethod==="cash").length,"#15803d"],["Card",jobs.filter(j=>j.payMethod==="card").length,"#2563eb"],["Bank",jobs.filter(j=>j.payMethod==="bank").length,"#7c3aed"]].map(([method,count,col])=>(
          <div key={method} style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"12px 10px",textAlign:"center",boxShadow:"0 1px 2px rgba(0,0,0,0.04)",borderTop:`3px solid ${col}`}}>
            <div style={{fontSize:26,fontWeight:800,color:col,lineHeight:1}}>{count}</div>
            <div style={{fontSize:9,color:C.muted,fontWeight:700,letterSpacing:1,textTransform:"uppercase",marginTop:4}}>{method}</div>
          </div>
        ))}
      </div>

      {/* Top customers */}
      <div style={{margin:"0 16px 12px",background:C.white,border:`1px solid ${C.border}`,borderRadius:14,overflow:"hidden",boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
        <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,padding:"14px 16px 8px"}}>Top Customers</div>
        {topCustomers.map((c,i)=>(
          <div key={c.name} style={{display:"flex",alignItems:"center",gap:12,padding:"11px 16px",borderBottom:`1px solid ${C.border}`}}>
            <div style={{width:26,height:26,borderRadius:8,background:C.blueSoft,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,color:C.blue,flexShrink:0}}>{i+1}</div>
            <div style={{flex:1}}><div style={{fontSize:13,fontWeight:700}}>{c.name}</div><div style={{fontSize:11,color:C.muted,marginTop:1}}>{c.jobs} job{c.jobs!==1?"s":""}</div></div>
            <div style={{fontSize:15,fontWeight:800,color:C.green}}>${c.revenue.toLocaleString()}</div>
          </div>
        ))}
      </div>

      {/* ③ XERO EXPORT */}
      <div style={{margin:"0 16px 12px",background:C.white,border:`1px solid ${C.border}`,borderRadius:14,overflow:"hidden",boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
        <div style={{background:"#1AB4D7",padding:"14px 16px",display:"flex",alignItems:"center",gap:12}}>
          <div style={{width:36,height:36,background:"white",borderRadius:8,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:18,fontWeight:800,color:"#1AB4D7"}}>X</div>
          <div><div style={{fontSize:15,fontWeight:800,color:"white"}}>Xero Export</div><div style={{fontSize:11,color:"rgba(255,255,255,0.8)"}}>Import invoices directly into Xero</div></div>
        </div>
        <div style={{padding:"14px 16px"}}>
          <div style={{fontSize:13,color:C.muted,marginBottom:12,lineHeight:1.65}}>
            Export all <strong>{jobs.length} invoices</strong> as a Xero-compatible CSV. In Xero: go to <strong>Accounts → Sales → Import</strong>.
          </div>
          <div style={{background:"#f0f9ff",border:"1px solid #bae6fd",borderRadius:10,padding:"10px 14px",marginBottom:14}}>
            <div style={{fontSize:11,fontWeight:700,color:"#0369a1",marginBottom:6}}>What's exported:</div>
            {["Customer name","Invoice number & dates","Bin size + description","Amount ex GST + GST code","Paid / Authorised status"].map(item=>(
              <div key={item} style={{fontSize:12,color:"#0c4a6e",marginBottom:2}}>✓ {item}</div>
            ))}
          </div>
          {xeroExported&&<div style={{background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:10,padding:"10px 14px",marginBottom:10,fontSize:13,fontWeight:700,color:C.green}}>✓ CSV downloaded — import into Xero now</div>}
          <button onClick={exportXero} style={{background:"#1AB4D7",color:"white",border:"none",borderRadius:10,padding:"13px",fontSize:14,fontWeight:700,cursor:"pointer",width:"100%",fontFamily:F,marginBottom:8}}>
            ⬇ Download Xero CSV ({jobs.length} invoices)
          </button>
          <div style={{fontSize:11,color:C.muted,textAlign:"center",lineHeight:1.6}}>Xero → Accounts → Sales → Import → Choose file → Import</div>
        </div>
      </div>

      {/* Jobs CSV */}
      <div style={{padding:"0 16px 24px"}}>
        <button onClick={exportJobsCSV} style={g.btnSoft}>📋 Export All Jobs as CSV</button>
      </div>
    </div>
  );
};

// ── LEAFLET MAP ───────────────────────────────────────────────────────────────
const LeafletMap = ({bins,drivers,onOpenJob}) => {
  const mapRef=useRef(null); const mapInst=useRef(null); const [sel,setSel]=useState(null);
  useEffect(()=>{
    const load=async()=>{
      if(!document.getElementById("leaflet-css")){const l=document.createElement("link");l.id="leaflet-css";l.rel="stylesheet";l.href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";document.head.appendChild(l);}
      if(!window.L){await new Promise((res,rej)=>{const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
      if(mapInst.current||!mapRef.current)return;
      const L=window.L;
      const map=L.map(mapRef.current,{center:[-31.95,115.86],zoom:10,zoomControl:true,attributionControl:false});
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19}).addTo(map);
      mapInst.current=map;
      const cols={active:"#2563eb",pickup:"#d97706",overdue:"#dc2626",completed:"#16a34a"};
      bins.filter(b=>b.status!=="completed").forEach(bin=>{
        const col=cols[bin.status]||"#2563eb";
        const icon=L.divIcon({className:"",html:`<div style="background:white;border:3px solid ${col};border-radius:50%;width:36px;height:36px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.25);font-size:11px;font-weight:800;color:${col};font-family:sans-serif;cursor:pointer;">${bin.size.replace("m³","")}</div>`,iconSize:[36,36],iconAnchor:[18,18]});
        L.marker([bin.lat,bin.lng],{icon}).on("click",()=>setSel({...bin})).bindTooltip(`<b>${bin.customer}</b><br>${bin.size} · ${bin.suburb}`,{direction:"top",offset:[0,-20],className:"rs-tt"}).addTo(map);
      });
      drivers.forEach(d=>{
        const icon=L.divIcon({className:"",html:`<div style="background:#1e40af;border:2px solid white;border-radius:50%;width:36px;height:36px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3);font-size:15px;">🚛</div><div style="background:#1e40af;color:white;font-size:9px;font-weight:800;text-align:center;border-radius:4px;padding:1px 4px;margin-top:2px;font-family:sans-serif;">${d.name}</div>`,iconSize:[36,50],iconAnchor:[18,18]});
        L.marker([d.lat,d.lng],{icon}).addTo(map);
      });
    };
    load().catch(console.error);
    return()=>{if(mapInst.current){mapInst.current.remove();mapInst.current=null;}};
  },[]);
  return (
    <div style={{margin:"0 16px",borderRadius:14,overflow:"hidden",border:`1px solid ${C.border}`,boxShadow:"0 2px 8px rgba(0,0,0,0.1)",position:"relative"}}>
      <style>{`.rs-tt{background:white!important;border:1px solid #e2e8f0!important;border-radius:8px!important;padding:6px 10px!important;font-family:'DM Sans',sans-serif!important;font-size:12px!important;box-shadow:0 2px 8px rgba(0,0,0,0.12)!important;}.rs-tt::before{display:none!important;}.leaflet-control-zoom{border:none!important;box-shadow:0 1px 4px rgba(0,0,0,0.15)!important;border-radius:10px!important;overflow:hidden;}.leaflet-control-zoom a{background:white!important;color:#334155!important;border:none!important;}`}</style>
      <div ref={mapRef} style={{height:360,width:"100%"}}/>
      <div style={{position:"absolute",top:10,left:10,zIndex:1000,background:"white",borderRadius:9,padding:"8px 11px",boxShadow:"0 1px 6px rgba(0,0,0,0.12)",display:"flex",flexDirection:"column",gap:5}}>
        {Object.entries(STATUS_CFG).filter(([k])=>k!=="completed").map(([k,v])=><div key={k} style={{display:"flex",alignItems:"center",gap:7}}><div style={{width:10,height:10,borderRadius:"50%",background:v.dot,border:"2px solid white",boxShadow:`0 0 0 1.5px ${v.dot}`}}/><span style={{fontSize:10,color:C.muted,fontFamily:F,fontWeight:600}}>{v.label}</span></div>)}
      </div>
      {sel&&(
        <div style={{position:"absolute",bottom:0,left:0,right:0,zIndex:1000,background:"white",borderTop:`3px solid ${STATUS_CFG[sel.status].dot}`,padding:"13px 15px",boxShadow:"0 -2px 12px rgba(0,0,0,0.1)"}}>
          <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
            <div><div style={{fontSize:15,fontWeight:700}}>{sel.customer}</div><div style={{fontSize:11,color:C.muted,marginTop:1}}>{sel.address}, {sel.suburb}</div></div>
            <div style={{display:"flex",alignItems:"center",gap:8}}><span style={g.badge(sel.status)}>{STATUS_CFG[sel.status].label}</span><button onClick={()=>setSel(null)} style={{background:"none",border:"none",fontSize:18,cursor:"pointer",color:C.muted,padding:0,lineHeight:1}}>×</button></div>
          </div>
          <div style={{display:"flex",gap:12,marginBottom:10,fontSize:12,color:C.muted}}>
            <span><b style={{color:C.text}}>{sel.size}</b></span><span>Day <b style={{color:C.text}}>{sel.daysOut}</b></span>
            <span style={{color:sel.paid?C.green:C.red,fontWeight:700}}>{sel.paid?"✓ Paid":"⚠ Unpaid"}</span>
            {sel.signature&&<span style={{color:C.green,fontWeight:700}}>✍ Signed</span>}
            {sel.photos?.length>0&&<span style={{color:C.blue,fontWeight:700}}>📷 {sel.photos.length}</span>}
          </div>
          <div style={{display:"flex",gap:8}}>
            <a href={`tel:${sel.phone}`} style={{flex:1,background:C.bg,border:`1px solid ${C.border}`,borderRadius:8,padding:"9px 0",fontSize:11,fontWeight:700,color:C.slate,textAlign:"center",textDecoration:"none",fontFamily:F}}>📞 Call</a>
            <a href={`sms:${sel.phone}?body=${encodeURIComponent(`Hi ${sel.customer}, Reece from Rapid Skips is on his way — ETA 20 mins. 🚛 0402 742 445`)}`} style={{flex:1,background:C.amberSoft,border:`1px solid ${C.amberBorder}`,borderRadius:8,padding:"9px 0",fontSize:11,fontWeight:700,color:C.amber,textAlign:"center",textDecoration:"none",fontFamily:F}}>🚛 OMW</a>
            <button onClick={()=>onOpenJob(sel.id)} style={{flex:2,background:C.blue,border:"none",borderRadius:8,padding:"9px 0",fontSize:11,fontWeight:700,color:"white",cursor:"pointer",fontFamily:F}}>Open Job →</button>
          </div>
        </div>
      )}
    </div>
  );
};

// ── BOOKING ───────────────────────────────────────────────────────────────────
const Booking = ({onDone,showToast,inventory}) => {
  const [step,setStep]=useState(1);const [done,setDone]=useState(null);
  const [form,setForm]=useState({name:"",phone:"",email:"",suburb:"",address:"",waste:"",date:"",notes:"",size:null});
  const upd=(k,v)=>setForm(f=>({...f,[k]:v}));
  const binOpt=BIN_OPTIONS.find(b=>b.size===form.size);
  const getAvail=sz=>inventory.filter(b=>b.size===sz&&b.physStatus==="available").length;
  const submit=()=>{
    const nb={id:`B${String(nextId++).padStart(3,"0")}`,customer:form.name,phone:form.phone,email:form.email,suburb:form.suburb,address:form.address,size:form.size,status:"active",daysOut:0,lat:-31.92+(Math.random()-0.5)*0.3,lng:115.87+(Math.random()-0.5)*0.3,waste:form.waste||"General Waste",price:binOpt?.price||570,paid:false,payMethod:"",deliveryDate:form.date||new Date().toISOString().split("T")[0],notes:form.notes?[{date:new Date().toISOString().split("T")[0],text:form.notes}]:[],checklist:{delivered:false,positionConfirmed:false,conditionNoted:false,pickupBooked:false},invoiceSent:false,invoiceNum:`INV-${String(nextId-1).padStart(3,"0")}`,photos:[],signature:null,onMyWaySent:false,reminderSent:false};
    setDone(nb);showToast("✓ Job booked!");setTimeout(()=>onDone(nb),2000);
  };
  if(done)return<div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"65vh",gap:14,padding:32,textAlign:"center"}}><div style={{width:68,height:68,background:C.greenSoft,border:`2px solid ${C.greenBorder}`,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:28}}>✓</div><div style={{fontSize:22,fontWeight:800}}>Job Booked!</div><div style={{fontSize:14,color:C.muted,lineHeight:1.7,background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 20px"}}><strong>{done.customer}</strong><br/>{done.size} → {done.suburb}<br/>{fmtDate(done.deliveryDate)}<br/><span style={{color:C.blue,fontWeight:700}}>{done.invoiceNum}</span></div></div>;
  return(
    <div>
      <div style={{padding:"14px 18px 0"}}><div style={{fontSize:18,fontWeight:800,letterSpacing:-0.3}}>New Booking</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>Log a job while on the phone</div></div>
      <div style={{display:"flex",padding:"14px 18px 0"}}>
        {["Bin Size","Details","Confirm"].map((label,i)=>{const sn=i+1,active=step===sn,dne=step>sn;return(
          <div key={label} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",position:"relative"}}>
            {i<2&&<div style={{position:"absolute",top:12,left:"50%",right:"-50%",height:2,background:dne?C.blue:C.border,zIndex:0}}/>}
            <div style={{width:24,height:24,borderRadius:"50%",background:dne||active?C.blue:C.white,border:`2px solid ${dne||active?C.blue:C.border}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:800,color:dne||active?"white":C.muted,zIndex:1,marginBottom:4}}>{dne?"✓":sn}</div>
            <div style={{fontSize:9,fontWeight:700,color:active?C.blue:C.muted,textTransform:"uppercase"}}>{label}</div>
          </div>
        );})}
      </div>
      {step===1&&(
        <div style={{padding:"14px 0 0"}}>
          <div style={g.sLbl}>Select Bin Size</div>
          {BIN_OPTIONS.map(opt=>{const sel=form.size===opt.size;const avail=getAvail(opt.size);const none=avail===0;return(
            <div key={opt.size} onClick={()=>!none&&upd("size",opt.size)} style={{margin:"0 16px 10px",background:none?"#fafafa":C.white,border:`2px solid ${sel?C.blue:none?C.redBorder:C.border}`,borderRadius:12,padding:16,cursor:none?"not-allowed":"pointer",display:"flex",alignItems:"center",gap:14,opacity:none?0.75:1,boxShadow:sel?`0 0 0 3px ${C.blueSoft}`:"0 1px 2px rgba(0,0,0,0.04)"}}>
              <div style={{width:46,height:46,borderRadius:10,background:sel?C.blueSoft:none?C.redSoft:C.bg,display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,border:`1px solid ${sel?C.blueTint:none?C.redBorder:C.border}`}}>🗑</div>
              <div style={{flex:1}}><div style={{fontSize:17,fontWeight:800,color:sel?C.blue:none?C.red:C.text}}>{opt.size}</div><div style={{fontSize:12,color:C.muted,marginTop:2}}>{opt.desc}</div><div style={{fontSize:11,fontWeight:700,marginTop:4,color:none?C.red:avail<=1?C.amber:C.green}}>{none?"⚠ None available":avail===1?`⚠ Only ${avail} left`:`✓ ${avail} available`}</div></div>
              <div style={{textAlign:"right"}}><div style={{fontSize:19,fontWeight:800}}>${opt.price}</div><div style={{fontSize:10,color:C.muted}}>+GST · 7 days</div></div>
            </div>
          );})}
          <div style={{padding:"4px 16px"}}><button style={{...g.btn,opacity:form.size?1:0.4}} disabled={!form.size} onClick={()=>setStep(2)}>Next — Customer Details</button></div>
        </div>
      )}
      {step===2&&(
        <div style={{padding:"14px 16px 0"}}>
          <div style={{background:C.blueSoft,border:`1px solid ${C.blueTint}`,borderRadius:10,padding:"10px 14px",marginBottom:14,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{fontSize:13,fontWeight:700,color:C.blue}}>{form.size} — ${binOpt?.price} + GST</div>
            <button onClick={()=>setStep(1)} style={{background:"none",border:"none",color:C.muted,fontSize:11,cursor:"pointer",fontFamily:F}}>Change</button>
          </div>
          {[["Customer Name *","name","text","John Smith"],["Phone *","phone","tel","04XX XXX XXX"],["Email","email","email","john@email.com"]].map(([lbl,key,type,ph])=>(
            <div key={key} style={g.fg}><label style={g.label}>{lbl}</label><input style={g.input} value={form[key]} onChange={e=>upd(key,e.target.value)} placeholder={ph} type={type}/></div>
          ))}
          <div style={g.fg}><label style={g.label}>Suburb *</label><select style={g.input} value={form.suburb} onChange={e=>upd("suburb",e.target.value)}><option value="">Select suburb...</option>{SUBURBS.map(s=><option key={s}>{s}</option>)}</select></div>
          <div style={g.fg}><label style={g.label}>Street Address *</label><input style={g.input} value={form.address} onChange={e=>upd("address",e.target.value)} placeholder="123 Main Street"/></div>
          <div style={g.fg}><label style={g.label}>Waste Type</label><select style={g.input} value={form.waste} onChange={e=>upd("waste",e.target.value)}><option value="">Select...</option>{WASTE_TYPES.map(w=><option key={w}>{w}</option>)}</select></div>
          <div style={g.fg}><label style={g.label}>Delivery Date</label><input style={g.input} value={form.date} onChange={e=>upd("date",e.target.value)} type="date"/></div>
          <div style={g.fg}><label style={g.label}>Notes</label><textarea style={{...g.input,minHeight:60,resize:"vertical"}} value={form.notes} onChange={e=>upd("notes",e.target.value)} placeholder="Gate codes, placement notes..."/></div>
          <div style={{display:"flex",gap:8,paddingBottom:16}}><button style={g.btnSoft} onClick={()=>setStep(1)}>Back</button><button style={{...g.btn,opacity:(form.name&&form.phone&&form.suburb&&form.address)?1:0.4}} disabled={!form.name||!form.phone||!form.suburb||!form.address} onClick={()=>setStep(3)}>Review Order</button></div>
        </div>
      )}
      {step===3&&(
        <div style={{padding:"14px 16px 0"}}>
          <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:14,marginBottom:14,overflow:"hidden",boxShadow:"0 1px 3px rgba(0,0,0,0.05)"}}>
            <div style={{background:C.blue,padding:"14px 16px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <div><div style={{fontSize:12,color:"rgba(255,255,255,0.65)"}}>Booking for</div><div style={{fontSize:17,fontWeight:800,color:"white"}}>{form.name}</div></div>
              <div style={{textAlign:"right"}}><div style={{fontSize:22,fontWeight:800,color:"white"}}>${binOpt?.price}</div><div style={{fontSize:10,color:"rgba(255,255,255,0.6)"}}>+GST · 7-day hire</div></div>
            </div>
            {[["Bin",form.size],["Phone",form.phone],["Address",`${form.address}, ${form.suburb}`],["Waste",form.waste||"Not specified"],["Delivery",form.date?fmtDate(form.date):"TBC"],["Total inc GST",`$${Math.round((binOpt?.price||0)*1.1)}`]].map(([k,v])=>(
              <div key={k} style={g.dRow}><span style={{...g.dKey,paddingLeft:2}}>{k}</span><span style={{...g.dVal,color:k==="Total inc GST"?C.blue:C.text}}>{v}</span></div>
            ))}
          </div>
          <div style={{display:"flex",gap:8,paddingBottom:16}}><button style={g.btnSoft} onClick={()=>setStep(2)}>Edit</button><button style={g.btn} onClick={submit}>✓ Confirm & Book Job</button></div>
        </div>
      )}
    </div>
  );
};

// ── CALENDAR ──────────────────────────────────────────────────────────────────
const CalendarView = ({jobs,onOpen}) => {
  const days=Array.from({length:8},(_,i)=>{const d=new Date(TODAY);d.setDate(d.getDate()+(i-1));return d;});
  const binsForDay=d=>jobs.filter(b=>b.deliveryDate&&new Date(b.deliveryDate).toDateString()===d.toDateString());
  const pickupsForDay=d=>jobs.filter(b=>{if(!b.deliveryDate||b.status==="completed")return false;const p=new Date(b.deliveryDate);p.setDate(p.getDate()+7);return p.toDateString()===d.toDateString();});
  const dayLabel=(d,i)=>{if(i===1)return"Today";if(i===0)return"Yesterday";if(i===2)return"Tomorrow";return d.toLocaleDateString("en-AU",{weekday:"short",day:"numeric",month:"short"});};
  return(
    <div>
      <div style={{padding:"14px 18px 10px"}}><div style={{fontSize:18,fontWeight:800,letterSpacing:-0.3}}>Schedule</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>8-day delivery & pickup view</div></div>
      {days.map((d,i)=>{const deliveries=binsForDay(d),pickups=pickupsForDay(d),isToday=i===1,hasItems=deliveries.length||pickups.length;return(
        <div key={i} style={{margin:"0 16px 8px",background:C.white,border:`1px solid ${isToday?C.blueTint:C.border}`,borderRadius:12,overflow:"hidden",boxShadow:"0 1px 2px rgba(0,0,0,0.04)",borderLeft:isToday?`3px solid ${C.blue}`:"none",opacity:!hasItems&&!isToday?0.5:1}}>
          <div style={{padding:"10px 14px",borderBottom:hasItems?`1px solid ${C.border}`:"none"}}><div style={{fontSize:13,fontWeight:800,color:isToday?C.blue:C.text}}>{dayLabel(d,i)}</div><div style={{fontSize:10,color:C.muted,marginTop:1}}>{d.toLocaleDateString("en-AU",{weekday:"long",day:"numeric",month:"long"})}{!hasItems&&" — No jobs"}</div></div>
          {deliveries.map(b=><div key={b.id} onClick={()=>onOpen(b.id)} style={{padding:"9px 14px",borderBottom:`1px solid ${C.border}`,cursor:"pointer",display:"flex",alignItems:"center",gap:10}}><div style={{width:28,height:28,borderRadius:7,background:C.blueSoft,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,flexShrink:0}}>📦</div><div style={{flex:1}}><div style={{fontSize:13,fontWeight:700}}>Delivery — {b.customer}</div><div style={{fontSize:11,color:C.muted}}>{b.size} · {b.suburb}</div></div><span style={g.badge(b.status)}>{STATUS_CFG[b.status].label}</span></div>)}
          {pickups.map(b=><div key={b.id+"-p"} onClick={()=>onOpen(b.id)} style={{padding:"9px 14px",borderBottom:`1px solid ${C.border}`,cursor:"pointer",display:"flex",alignItems:"center",gap:10}}><div style={{width:28,height:28,borderRadius:7,background:C.amberSoft,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,flexShrink:0}}>🚛</div><div style={{flex:1}}><div style={{fontSize:13,fontWeight:700}}>Pickup Due — {b.customer}</div><div style={{fontSize:11,color:C.muted}}>{b.size} · {b.suburb}</div></div><span style={g.badge("pickup")}>Pickup</span></div>)}
        </div>
      );})}
    </div>
  );
};

// ── RATINGS ───────────────────────────────────────────────────────────────────
const RatingsScreen = ({jobs,ratings,onUpdateRating}) => {
  const [sel,setSel]=useState(null);const [eR,setER]=useState(0);const [eT,setET]=useState([]);const [eN,setEN]=useState("");const [search,setSearch]=useState("");
  const byC={};jobs.forEach(b=>{if(!byC[b.customer])byC[b.customer]={name:b.customer,phone:b.phone,jobs:[]};byC[b.customer].jobs.push(b);});
  const clients=Object.values(byC).filter(c=>c.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>(ratings[b.name]?.rating||0)-(ratings[a.name]?.rating||0));
  const openEdit=c=>{const r=ratings[c.name]||{rating:0,tags:[],note:""};setSel(c);setER(r.rating);setET([...r.tags]);setEN(r.note||"");};
  const toggleTag=tag=>setET(t=>t.includes(tag)?t.filter(x=>x!==tag):[...t,tag]);
  const save=()=>{onUpdateRating(sel.name,{rating:eR,tags:eT,note:eN,jobs:sel.jobs.length});setSel(null);};
  if(sel)return(
    <div>
      <div style={{background:C.white,borderBottom:`1px solid ${C.border}`,padding:"13px 18px"}}>
        <button onClick={()=>setSel(null)} style={{background:"none",border:"none",color:C.blue,fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:F,padding:0,marginBottom:10}}>← Back</button>
        <div style={{fontSize:20,fontWeight:800}}>{sel.name}</div>
        <div style={{fontSize:12,color:C.muted,marginTop:2}}>{sel.phone} · {sel.jobs.length} job{sel.jobs.length!==1?"s":""}</div>
      </div>
      <div style={{padding:"16px 16px 0"}}>
        <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"18px 16px",marginBottom:12,textAlign:"center",boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
          <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:12}}>Overall Rating</div>
          <div style={{display:"flex",justifyContent:"center",gap:6,marginBottom:10}}>{[1,2,3,4,5].map(n=><span key={n} onClick={()=>setER(n)} style={{fontSize:36,cursor:"pointer",color:n<=eR?"#f59e0b":"#e2e8f0"}}>★</span>)}</div>
          <div style={{fontSize:14,fontWeight:700,color:eR>=4?C.green:eR>=3?C.amber:eR>0?C.red:C.muted}}>{eR===0?"Tap to rate":eR===1?"Poor — avoid":eR===2?"Below average":eR===3?"Average":eR===4?"Good customer":"Excellent! ⭐"}</div>
        </div>
        <div style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"14px 16px",marginBottom:12,boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}>
          <div style={{fontSize:11,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:C.muted,marginBottom:10}}>Tags</div>
          <div style={{display:"flex",flexWrap:"wrap",gap:7}}>
            {CUSTOMER_TAGS.map(tag=>{const active=eT.includes(tag);const tc=TAG_COLOR[tag]||{bg:C.bg,text:C.slate,border:C.border};return(
              <button key={tag} onClick={()=>toggleTag(tag)} style={{background:active?tc.bg:C.white,border:`1.5px solid ${active?tc.border:C.border}`,borderRadius:20,padding:"5px 12px",fontSize:12,fontWeight:700,color:active?tc.text:C.muted,cursor:"pointer",fontFamily:F}}>{active?"✓ ":""}{tag}</button>
            );})}
          </div>
        </div>
        <div style={{...g.fg}}><label style={g.label}>Private Note</label><textarea style={{...g.input,minHeight:80,resize:"vertical"}} value={eN} onChange={e=>setEN(e.target.value)} placeholder="Only you can see this..."/></div>
        <div style={{display:"flex",gap:8,paddingBottom:20}}><button style={g.btnSoft} onClick={()=>setSel(null)}>Cancel</button><button style={g.btn} onClick={save}>Save Rating</button></div>
      </div>
    </div>
  );
  return(
    <div>
      <div style={{padding:"14px 18px 10px"}}><div style={{fontSize:18,fontWeight:800,letterSpacing:-0.3}}>Customer Ratings</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>{clients.length} customers · sorted by rating</div></div>
      <div style={{padding:"0 16px 10px"}}><input style={g.input} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search customers..."/></div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,padding:"0 16px 12px"}}>
        {[["5★",Object.values(ratings).filter(r=>r.rating===5).length,"#f59e0b"],["Avoid",Object.values(ratings).filter(r=>r.rating<=2&&r.rating>0).length,C.red],["Burn List",Object.values(ratings).filter(r=>r.tags?.includes("Burn List")).length,"#ef4444"]].map(([l,n,col])=>(
          <div key={l} style={{background:C.white,border:`1px solid ${C.border}`,borderRadius:12,padding:"12px 10px",textAlign:"center",boxShadow:"0 1px 2px rgba(0,0,0,0.04)"}}><div style={{fontSize:22,fontWeight:800,color:col}}>{n}</div><div style={{fontSize:9,color:C.muted,fontWeight:700,letterSpacing:1,textTransform:"uppercase",marginTop:3}}>{l}</div></div>
        ))}
      </div>
      <div style={g.card}>
        {clients.map((c,i)=>{const r=ratings[c.name];const isBurn=r?.tags?.includes("Burn List");return(
          <div key={i} onClick={()=>openEdit(c)} style={g.row}>
            <div style={{width:42,height:42,borderRadius:11,background:isBurn?"#1f0000":r?.rating>=4?C.greenSoft:r?.rating>=3?C.amberSoft:r?.rating>0?C.redSoft:C.bg,display:"flex",alignItems:"center",justifyContent:"center",fontSize:17,fontWeight:800,color:isBurn?"#ef4444":r?.rating>=4?C.green:r?.rating>=3?C.amber:r?.rating>0?C.red:C.muted,flexShrink:0,border:`1px solid ${isBurn?"#7f1d1d":r?.rating>=4?C.greenBorder:r?.rating>=3?C.amberBorder:r?.rating>0?C.redBorder:C.border}`}}>{isBurn?"🚫":c.name[0]}</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:14,fontWeight:700,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>{c.name}{r?.tags?.slice(0,2).map(tag=>{const tc=TAG_COLOR[tag]||{bg:C.bg,text:C.muted,border:C.border};return<span key={tag} style={{background:tc.bg,color:tc.text,borderRadius:4,padding:"1px 6px",fontSize:9,fontWeight:700}}>{tag}</span>;})}</div>
              <div style={{fontSize:11,color:C.muted,marginTop:3}}>{c.jobs.length} job{c.jobs.length!==1?"s":""} · ${c.jobs.reduce((a,b)=>a+b.price,0)} total</div>
            </div>
            <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4,flexShrink:0}}>
              {r?.rating?<RatingBadge rating={r.rating}/>:<span style={{fontSize:10,color:C.muted,fontWeight:600}}>Unrated</span>}
              <span style={{fontSize:10,color:C.muted}}>›</span>
            </div>
          </div>
        );})}
      </div>
    </div>
  );
};

// ── FLEET INVENTORY ───────────────────────────────────────────────────────────
const InventoryScreen = ({inventory,onUpdateInventory}) => {
  const [filterSize,setFS]=useState("all");const [filterPhys,setFP]=useState("all");const [editBin,setEB]=useState(null);const [showAdd,setSA]=useState(false);const [newBin,setNB]=useState({size:"4m³",condition:"Good",notes:""});
  const filtered=inventory.filter(b=>(filterSize==="all"||b.size===filterSize)&&(filterPhys==="all"||b.physStatus===filterPhys));
  const avail={};["4m³","6m³","8m³"].forEach(sz=>{avail[sz]={total:inventory.filter(b=>b.size===sz).length,avlbl:inventory.filter(b=>b.size===sz&&b.physStatus==="available").length,deploy:inventory.filter(b=>b.size===sz&&b.physStatus==="deployed").length,repair:inventory.filter(b=>b.size===sz&&b.physStatus==="repair").length};});
  if(editBin){const bin=inventory.find(b=>b.id===editBin);if(!bin)return null;return(
    <div>
      <div style={{background:C.white,borderBottom:`1px solid ${C.border}`,padding:"13px 18px"}}>
        <button onClick={()=>setEB(null)} style={{background:"none",border:"none",color:C.blue,fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:F,padding:0,marginBottom:10}}>← Back</button>
        <div style={{fontSize:20,fontWeight:800}}>{bin.id}</div><div style={{fontSize:12,color:C.muted,marginTop:2}}>{bin.size} Skip Bin</div>
      </div>
      <div style={{padding:"14px 16px 0"}}>
        <div style={g.sLbl}>Status</div>
        <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
          {Object.entries(PHYS_STATUS).map(([key,cfg])=>(
            <button key={key} onClick={()=>{onUpdateInventory(bin.id,{physStatus:key});setEB(null);}} style={{display:"flex",alignItems:"center",gap:12,background:bin.physStatus===key?cfg.bg:C.white,border:`2px solid ${bin.physStatus===key?cfg.border:C.border}`,borderRadius:11,padding:"13px 16px",cursor:"pointer",fontFamily:F,textAlign:"left"}}>
              <div style={{width:12,height:12,borderRadius:"50%",background:cfg.color,flexShrink:0}}/>
              <div style={{flex:1}}><div style={{fontSize:14,fontWeight:700,color:cfg.color}}>{cfg.label}</div><div style={{fontSize:11,color:C.muted,marginTop:1}}>{key==="available"?"Ready to deliver":key==="deployed"?"At a customer site":key==="repair"?"Needs maintenance":"Out of service permanently"}</div></div>
              {bin.physStatus===key&&<span style={{color:cfg.color,fontWeight:800,fontSize:16}}>✓</span>}
            </button>
          ))}
        </div>
        <div style={g.fg}><label style={g.label}>Condition</label><div style={{display:"flex",gap:8}}>{["Good","Fair","Poor","Write-off"].map(c=><button key={c} onClick={()=>onUpdateInventory(bin.id,{condition:c})} style={{flex:1,background:bin.condition===c?C.blue:C.white,border:`1px solid ${bin.condition===c?C.blue:C.border}`,borderRadius:8,padding:"9px 4px",fontSize:11,fontWeight:700,color:bin.condition===c?"white":C.muted,cursor:"pointer",fontFamily:F}}>{c}</button>)}</div></div>
        <div style={g.fg}><label style={g.label}>Notes</label><textarea style={{...g.input,minHeight:70,resize:"vertical"}} defaultValue={bin.notes} onBlur={e=>onUpdateInventory(bin.id,{notes:e.target.value})} placeholder="Damage notes, repair history..."/></div>
      </div>
    </div>
  );}
  return(
    <div>
      <div style={{padding:"14px 18px 10px",display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
        <div><div style={{fontSize:18,fontWeight:800,letterSpacing:-0.3}}>Bin Fleet</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>{inventory.length} bins total</div></div>
        <button onClick={()=>setSA(true)} style={{background:C.blue,border:"none",borderRadius:9,padding:"8px 14px",fontSize:12,fontWeight:700,color:"white",cursor:"pointer",fontFamily:F}}>+ Add Bin</button>
      </div>
      <div style={{padding:"0 16px 12px",display:"flex",flexDirection:"column",gap:10}}>
        {["4m³","6m³","8m³"].map(sz=>{const a=avail[sz];const urg=a.avlbl===0?"none":a.avlbl===1?"low":null;return(
          <div key={sz} style={{background:C.white,border:`1px solid ${urg==="none"?C.redBorder:urg==="low"?C.amberBorder:C.border}`,borderRadius:13,padding:"14px 16px",boxShadow:"0 1px 3px rgba(0,0,0,0.05)"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
              <div style={{fontSize:17,fontWeight:800}}>{sz} Skip Bins</div>
              {urg==="none"&&<span style={{background:C.redSoft,color:C.red,border:`1px solid ${C.redBorder}`,borderRadius:20,padding:"4px 12px",fontSize:11,fontWeight:800}}>⚠ NONE AVAIL</span>}
              {urg==="low"&&<span style={{background:C.amberSoft,color:C.amber,border:`1px solid ${C.amberBorder}`,borderRadius:20,padding:"4px 12px",fontSize:11,fontWeight:800}}>⚠ LOW STOCK</span>}
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:8,marginBottom:10}}>
              {[["Total",a.total,C.blue],["Avail",a.avlbl,a.avlbl===0?C.red:a.avlbl<=1?C.amber:C.green],["Out",a.deploy,"#2563eb"],["Repair",a.repair,C.amber]].map(([l,n,col])=>(
                <div key={l} style={{textAlign:"center",background:C.bg,borderRadius:9,padding:"8px 4px"}}><div style={{fontSize:22,fontWeight:800,color:col,lineHeight:1}}>{n}</div><div style={{fontSize:9,color:C.muted,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",marginTop:3}}>{l}</div></div>
              ))}
            </div>
            <div style={{display:"flex",height:8,borderRadius:6,overflow:"hidden",gap:1}}>
              <div style={{flex:a.avlbl,background:a.avlbl===0?C.redSoft:"#22c55e"}}/>
              <div style={{flex:a.deploy,background:"#93c5fd"}}/>
              <div style={{flex:a.repair,background:"#fde68a"}}/>
            </div>
          </div>
        );})}
      </div>
      <div style={{display:"flex",gap:6,padding:"0 16px 8px",overflowX:"auto"}}>
        {[["all","All"],["4m³","4m³"],["6m³","6m³"],["8m³","8m³"]].map(([v,l])=><button key={v} style={{background:filterSize===v?C.blue:C.white,border:`1px solid ${filterSize===v?C.blue:C.border}`,borderRadius:8,padding:"6px 12px",fontSize:11,fontWeight:700,color:filterSize===v?"white":C.muted,cursor:"pointer",whiteSpace:"nowrap",fontFamily:F}} onClick={()=>setFS(v)}>{l}</button>)}
        <div style={{width:1,background:C.border,margin:"0 2px"}}/>
        {[["all","All Status"],["available","Available"],["deployed","Deployed"],["repair","Repair"]].map(([v,l])=><button key={v} style={{background:filterPhys===v?C.slate:C.white,border:`1px solid ${filterPhys===v?C.slate:C.border}`,borderRadius:8,padding:"6px 12px",fontSize:11,fontWeight:700,color:filterPhys===v?"white":C.muted,cursor:"pointer",whiteSpace:"nowrap",fontFamily:F}} onClick={()=>setFP(v)}>{l}</button>)}
      </div>
      <div style={g.card}>
        {filtered.map((bin,i)=>{const cfg=PHYS_STATUS[bin.physStatus];return(
          <div key={bin.id} onClick={()=>setEB(bin.id)} style={g.row}>
            <div style={{width:42,height:42,borderRadius:10,background:cfg.bg,border:`1px solid ${cfg.border}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>🗑</div>
            <div style={{flex:1,minWidth:0}}><div style={{fontSize:14,fontWeight:700,display:"flex",alignItems:"center",gap:8}}>{bin.id}<span style={{background:cfg.bg,color:cfg.color,border:`1px solid ${cfg.border}`,borderRadius:20,padding:"2px 8px",fontSize:9,fontWeight:700}}>{cfg.label}</span></div><div style={{fontSize:11,color:C.muted,marginTop:2}}>{bin.size} · {bin.condition}{bin.notes?` · ${bin.notes.substring(0,35)}...`:""}</div></div>
            <span style={{fontSize:12,color:C.muted}}>›</span>
          </div>
        );})}
      </div>
      {showAdd&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:200,display:"flex",alignItems:"flex-end",justifyContent:"center"}}>
          <div style={{background:C.white,borderRadius:"16px 16px 0 0",width:"100%",maxWidth:430,padding:"20px 18px 32px"}}>
            <div style={{fontSize:17,fontWeight:800,marginBottom:16}}>Add New Bin</div>
            <div style={g.fg}><label style={g.label}>Bin Size</label><select style={g.input} value={newBin.size} onChange={e=>setNB(b=>({...b,size:e.target.value}))}>{["4m³","6m³","8m³"].map(s=><option key={s}>{s}</option>)}</select></div>
            <div style={g.fg}><label style={g.label}>Condition</label><select style={g.input} value={newBin.condition} onChange={e=>setNB(b=>({...b,condition:e.target.value}))}>{["Good","Fair","Poor"].map(s=><option key={s}>{s}</option>)}</select></div>
            <div style={g.fg}><label style={g.label}>Notes</label><input style={g.input} value={newBin.notes} onChange={e=>setNB(b=>({...b,notes:e.target.value}))} placeholder="Any notes..."/></div>
            <div style={{display:"flex",gap:8}}><button style={g.btnSoft} onClick={()=>setSA(false)}>Cancel</button><button style={g.btn} onClick={()=>{onUpdateInventory(null,{...newBin,id:`BIN-${newBin.size.replace("m³","")}-${String(inventory.filter(b=>b.size===newBin.size).length+1).padStart(2,"0")}`,physStatus:"available",lastService:new Date().toISOString().split("T")[0]},true);setSA(false);setNB({size:"4m³",condition:"Good",notes:""});}}>Add to Fleet</button></div>
          </div>
        </div>
      )}
    </div>
  );
};

// ── SETUP GUIDE SCREEN ────────────────────────────────────────────────────────
const SetupGuide = () => (
  <div style={{padding:"20px 18px",maxWidth:430,margin:"0 auto"}}>
    <div style={{textAlign:"center",padding:"20px 0 16px"}}>
      <div style={{fontSize:48,marginBottom:12}}>🔧</div>
      <div style={{fontSize:22,fontWeight:800,color:C.text,marginBottom:6}}>Connect Supabase</div>
      <div style={{fontSize:14,color:C.muted,lineHeight:1.6}}>To save your data permanently, connect this app to your free Supabase database.</div>
    </div>
    {[
      {n:"1",title:"Create free account",body:"Go to supabase.com → New Project → name it \"rapid-skips\" → choose a password → select Sydney (ap-southeast-2) region → Create project"},
      {n:"2",title:"Run the database schema",body:"In Supabase → SQL Editor → paste the contents of rapid-skips-schema.sql → Run. This creates all your tables."},
      {n:"3",title:"Create storage bucket",body:"Supabase → Storage → New Bucket → name: \"job-files\" → Public: ON → Create"},
      {n:"4",title:"Get your API keys",body:"Supabase → Settings → API → copy \"Project URL\" and \"anon public\" key"},
      {n:"5",title:"Paste keys into the app",body:"In this file, find SUPABASE_URL and SUPABASE_KEY at the top and replace the placeholder values with your real keys"},
      {n:"6",title:"Deploy to Vercel (free)",body:"Push to GitHub → connect to vercel.com → deploy. Share the URL with Jake — works on any phone browser, add to home screen for app feel."},
    ].map(({n,title,body})=>(
      <div key={n} style={{display:"flex",gap:14,marginBottom:16}}>
        <div style={{width:32,height:32,borderRadius:"50%",background:C.blue,color:"white",display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:800,flexShrink:0}}>{n}</div>
        <div><div style={{fontSize:14,fontWeight:700,color:C.text,marginBottom:3}}>{title}</div><div style={{fontSize:12,color:C.muted,lineHeight:1.6}}>{body}</div></div>
      </div>
    ))}
    <div style={{background:C.blueSoft,border:`1px solid ${C.blueTint}`,borderRadius:12,padding:"14px 16px",marginTop:8}}>
      <div style={{fontSize:13,fontWeight:700,color:C.blue,marginBottom:4}}>💡 Until you connect Supabase</div>
      <div style={{fontSize:12,color:C.blue,lineHeight:1.6}}>The app still works fully with demo data. Nothing saves permanently yet — that's all that's missing.</div>
    </div>
  </div>
);

// ── MAIN APP ──────────────────────────────────────────────────────────────────
export default function App() {
  const [jobs,setJobs]           = useState([]);
  const [inventory,setInventory] = useState([]);
  const [ratings,setRatings]     = useState({});
  const [loading,setLoading]     = useState(IS_CONFIGURED);
  const [dbError,setDbError]     = useState(null);
  const [screen,setScreen]       = useState("map");
  const [viewBinId,setViewBinId] = useState(null);
  const [viewInvBin,setViewInvBin]=useState(null);
  const [filterStatus,setFilter] = useState("all");
  const [toast,setToast]         = useState(null);

  const showToast = msg => setToast(msg);

  // ── Load all data from Supabase on mount ──────────────────────────────────
  useEffect(() => {
    if (!IS_CONFIGURED) {
      // Load demo data when not configured
      setJobs(INITIAL_JOBS);
      setInventory(INITIAL_INVENTORY);
      setRatings(INITIAL_RATINGS);
      return;
    }
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [jobRows, invRows, ratRows] = await Promise.all([
        sb.get("jobs", "?order=created_at.desc"),
        sb.get("inventory", "?order=id.asc"),
        sb.get("ratings", "?order=rating.desc"),
      ]);
      setJobs(jobRows.map(toJob));
      setInventory(invRows.map(toInventory));
      const ratObj = {};
      ratRows.forEach(r => { ratObj[r.customer_name] = toRating(r); });
      setRatings(ratObj);
      setDbError(null);
    } catch(e) {
      console.error("DB load error:", e);
      setDbError(e.message);
      // Fall back to demo data
      setJobs(INITIAL_JOBS);
      setInventory(INITIAL_INVENTORY);
      setRatings(INITIAL_RATINGS);
    }
    setLoading(false);
  };

  // ── Job operations ─────────────────────────────────────────────────────────
  const updateJob = async (id, changes) => {
    // Optimistic update
    setJobs(js => js.map(j => j.id===id ? {...j,...changes} : j));
    if (!IS_CONFIGURED) return;
    try {
      const job = jobs.find(j => j.id===id);
      if (!job) return;
      const merged = {...job,...changes};
      await sb.update("jobs", id, "id", fromJob(merged));
    } catch(e) { showToast("⚠ Save failed — check connection"); console.error(e); }
  };

  const addJob = async (nb) => {
    setJobs(js => [...js, nb]);
    setScreen("jobs");
    if (!IS_CONFIGURED) return;
    try {
      await sb.insert("jobs", fromJob(nb));
      showToast("✓ Job saved to database");
    } catch(e) { showToast("⚠ Job not saved — check connection"); console.error(e); }
  };

  const addPhoto = async (jobId, photo) => {
    const job = jobs.find(j => j.id===jobId);
    if (!job) return;
    let photoToSave = photo;

    // Upload actual image file to Supabase Storage
    if (IS_CONFIGURED && photo.file) {
      try {
        const path = `${jobId}/${Date.now()}-${photo.id}.jpg`;
        const url = await sb.uploadFile("job-files", path, photo.file);
        photoToSave = {...photo, dataUrl: url, url};
      } catch(e) { console.error("Photo upload failed:", e); }
    }

    const newPhotos = [...(job.photos||[]), photoToSave];
    setJobs(js => js.map(j => j.id===jobId ? {...j, photos:newPhotos} : j));
    if (!IS_CONFIGURED) return;
    try { await sb.update("jobs", jobId, "id", {photos: newPhotos}); }
    catch(e) { console.error("Photo save failed:", e); }
  };

  const deletePhoto = async (jobId, photoId) => {
    const job = jobs.find(j => j.id===jobId);
    if (!job) return;
    const newPhotos = (job.photos||[]).filter(p => p.id!==photoId);
    setJobs(js => js.map(j => j.id===jobId ? {...j, photos:newPhotos} : j));
    if (!IS_CONFIGURED) return;
    try { await sb.update("jobs", jobId, "id", {photos: newPhotos}); }
    catch(e) { console.error(e); }
  };

  const extendHire = async (id, extraDays, extraCost) => {
    const job = jobs.find(j => j.id===id);
    if (!job) return;
    const newNote = {date:new Date().toISOString().split("T")[0], text:`⏱ Hire extended ${extraDays} days (+$${extraCost} ex GST). New total: $${job.price+extraCost} ex GST.`};
    const changes = {price:job.price+extraCost, daysOut:job.daysOut+extraDays, status:"active", notes:[...job.notes, newNote]};
    setJobs(js => js.map(j => j.id===id ? {...j,...changes} : j));
    if (!IS_CONFIGURED) return;
    try { await sb.update("jobs", id, "id", {price:job.price+extraCost, days_out:job.daysOut+extraDays, status:"active", notes:[...job.notes, newNote]}); }
    catch(e) { showToast("⚠ Extend not saved"); console.error(e); }
  };

  // ── Inventory operations ───────────────────────────────────────────────────
  const updateInventory = async (id, fields, isNew=false) => {
    if (isNew) {
      setInventory(inv => [...inv, fields]);
      showToast("✓ Bin added");
      if (!IS_CONFIGURED) return;
      try { await sb.insert("inventory", {id:fields.id, size:fields.size, phys_status:fields.physStatus, condition:fields.condition, notes:fields.notes||"", last_service:fields.lastService}); }
      catch(e) { showToast("⚠ Not saved"); console.error(e); }
      return;
    }
    setInventory(inv => inv.map(b => b.id===id ? {...b,...fields} : b));
    showToast("✓ Updated");
    if (!IS_CONFIGURED) return;
    const dbFields = {};
    if (fields.physStatus !== undefined) dbFields.phys_status = fields.physStatus;
    if (fields.condition  !== undefined) dbFields.condition   = fields.condition;
    if (fields.notes      !== undefined) dbFields.notes       = fields.notes;
    try { await sb.update("inventory", id, "id", dbFields); }
    catch(e) { showToast("⚠ Not saved"); console.error(e); }
  };

  // ── Rating operations ──────────────────────────────────────────────────────
  const updateRating = async (name, data) => {
    setRatings(r => ({...r, [name]:data}));
    showToast("★ Rating saved");
    if (!IS_CONFIGURED) return;
    try {
      await sb.upsert("ratings", {customer_name:name, rating:data.rating, tags:data.tags, note:data.note, jobs_count:data.jobs||0});
    } catch(e) { showToast("⚠ Rating not saved"); console.error(e); }
  };

  // ── Derived values ─────────────────────────────────────────────────────────
  const overdue      = jobs.filter(b=>b.status==="overdue").length;
  const pickup       = jobs.filter(b=>b.status==="pickup").length;
  const unpaid       = jobs.filter(b=>!b.paid&&b.status!=="completed").length;
  const noSig        = jobs.filter(b=>b.status==="active"&&!b.signature).length;
  const noStock      = ["4m³","6m³","8m³"].filter(sz=>inventory.filter(b=>b.size===sz&&b.physStatus==="available").length===0);
  const filteredJobs = filterStatus==="all" ? jobs : jobs.filter(b=>b.status===filterStatus);
  const viewBin      = jobs.find(b=>b.id===viewBinId);

  const NAV=[{id:"map",icon:"◎",label:"Map"},{id:"booking",icon:"+",label:"Book"},{id:"jobs",icon:"≡",label:"Jobs"},{id:"fleet",icon:"🗑",label:"Fleet"},{id:"reports",icon:"📊",label:"Reports"}];
  const Logo=()=>(
    <div style={{display:"flex",alignItems:"center",gap:10}}>
      <div style={{width:34,height:34,background:C.blue,borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",color:"white",fontSize:12,fontWeight:800}}>RS</div>
      <div>
        <div style={{fontSize:17,fontWeight:800,letterSpacing:-0.3}}>Rapid Skips</div>
        <div style={{fontSize:10,color:C.muted,fontWeight:500}}>{IS_CONFIGURED?"Live — Supabase connected":"Demo mode — not connected"}</div>
      </div>
    </div>
  );

  // Loading spinner
  if(loading) return (
    <div style={{...g.app,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100vh",gap:14}}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
      <div style={{width:48,height:48,border:`4px solid ${C.border}`,borderTop:`4px solid ${C.blue}`,borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>
      <div style={{fontSize:14,color:C.muted,fontWeight:600}}>Loading Rapid Skips...</div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  if(viewInvBin){
    const live=jobs.find(b=>b.id===viewInvBin.id)||viewInvBin;
    return<div style={g.app}><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet"/><style>{`*{-webkit-tap-highlight-color:transparent;box-sizing:border-box;}select,input,textarea{-webkit-appearance:none;}`}</style>{toast&&<Toast msg={toast} onDone={()=>setToast(null)}/>}<div style={g.hdr}><Logo/></div><InvoiceView bin={live} onBack={()=>setViewInvBin(null)} onMarkPaid={(id,m)=>updateJob(id,{paid:true,payMethod:m,invoiceSent:true})} showToast={showToast}/></div>;
  }

  if(viewBin)return(
    <div style={g.app}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
      <style>{`*{-webkit-tap-highlight-color:transparent;box-sizing:border-box;}select,input,textarea{-webkit-appearance:none;}`}</style>
      {toast&&<Toast msg={toast} onDone={()=>setToast(null)}/>}
      <div style={g.hdr}><Logo/></div>
      <JobDetail bin={viewBin} onBack={()=>setViewBinId(null)} onUpdate={updateJob} onOpenInvoice={()=>setViewInvBin(viewBin)} showToast={showToast} ratings={ratings} onUpdateRating={updateRating} onAddPhoto={addPhoto} onDeletePhoto={deletePhoto} onExtend={extendHire}/>
    </div>
  );

  return(
    <>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
      <style>{`*{-webkit-tap-highlight-color:transparent;box-sizing:border-box;}select,input,textarea{-webkit-appearance:none;}@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.35}}`}</style>
      <div style={g.app}>
        {toast&&<Toast msg={toast} onDone={()=>setToast(null)}/>}
        <div style={g.hdr}>
          <Logo/>
          <div style={{background:C.greenSoft,border:`1px solid ${C.greenBorder}`,borderRadius:20,padding:"4px 10px",display:"flex",alignItems:"center",gap:5}}>
            <div style={{width:6,height:6,borderRadius:"50%",background:"#16a34a",animation:"pulse 2s infinite"}}/>
            <span style={{fontSize:10,fontWeight:700,color:C.green,letterSpacing:0.5}}>LIVE</span>
          </div>
        </div>

        {/* Alert bar */}
        {(overdue>0||unpaid>0||noSig>0||noStock.length>0)&&(
          <div style={{background:C.redSoft,borderBottom:`1px solid ${C.redBorder}`,padding:"8px 18px",display:"flex",gap:12,flexWrap:"wrap",alignItems:"center"}}>
            {overdue>0&&<span style={{fontSize:11,fontWeight:700,color:C.red}}>⚠ {overdue} overdue</span>}
            {pickup>0&&<span style={{fontSize:11,fontWeight:700,color:C.amber}}>↑ {pickup} pickup due</span>}
            {unpaid>0&&<span style={{fontSize:11,fontWeight:700,color:C.red}}>${jobs.filter(b=>!b.paid&&b.status!=="completed").reduce((a,b)=>a+b.price,0).toLocaleString()} unpaid</span>}
            {noSig>0&&<span style={{fontSize:11,fontWeight:700,color:C.amber}}>✍ {noSig} unsigned</span>}
            {noStock.length>0&&<span style={{fontSize:11,fontWeight:700,color:C.red}}>🗑 No {noStock.join(", ")} avail</span>}
          </div>
        )}

        {screen==="map"&&(
          <div>
            <div style={{padding:"14px 18px 10px"}}><div style={{fontSize:18,fontWeight:800,letterSpacing:-0.3}}>Live Fleet Map</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>Tap a bin · On My Way from popup</div></div>
            <LeafletMap bins={jobs} drivers={DRIVERS} onOpenJob={id=>setViewBinId(id)}/>
            <div style={g.sLbl}>Fleet Summary</div>
            <div style={g.statGrid}>
              <div style={g.statCard("#2563eb")}><div style={g.statNum("#2563eb")}>{jobs.filter(b=>b.status==="active").length}</div><div style={g.statLbl}>Active</div></div>
              <div style={g.statCard("#d97706")}><div style={g.statNum("#d97706")}>{pickup}</div><div style={g.statLbl}>Pickup</div></div>
              <div style={g.statCard("#dc2626")}><div style={g.statNum("#dc2626")}>{overdue}</div><div style={g.statLbl}>Overdue</div></div>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,padding:"8px 16px 4px"}}>
              <div style={g.statCard("#16a34a")}><div style={g.statNum("#16a34a")}>{jobs.filter(b=>b.status==="completed").length}</div><div style={g.statLbl}>Completed</div></div>
              <div style={g.statCard(C.red)}><div style={{...g.statNum(C.red),fontSize:20}}>${jobs.filter(b=>!b.paid&&b.status!=="completed").reduce((a,b)=>a+b.price,0).toLocaleString()}</div><div style={g.statLbl}>Outstanding</div></div>
            </div>
            <div style={g.sLbl}>Bin Availability</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,padding:"0 16px 8px"}}>
              {["4m³","6m³","8m³"].map(sz=>{const avail=inventory.filter(b=>b.size===sz&&b.physStatus==="available").length;const total=inventory.filter(b=>b.size===sz&&b.physStatus!=="retired").length;const col=avail===0?C.red:avail<=1?C.amber:C.green;return(
                <div key={sz} onClick={()=>setScreen("fleet")} style={{...g.statCard(col),cursor:"pointer"}}>
                  <div style={{...g.statNum(col),fontSize:22}}>{avail}<span style={{fontSize:11,fontWeight:600,color:C.muted}}>/{total}</span></div>
                  <div style={{...g.statLbl,marginTop:3}}>{sz} Free</div>
                  {avail===0&&<div style={{fontSize:9,color:C.red,fontWeight:700,marginTop:4}}>NONE AVAIL</div>}
                </div>
              );})}
            </div>
          </div>
        )}

        {screen==="booking"&&<Booking onDone={addJob} showToast={showToast} inventory={inventory}/>}

        {screen==="jobs"&&(
          <div>
            <div style={{padding:"14px 18px 0",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <div><div style={{fontSize:18,fontWeight:800,letterSpacing:-0.3}}>All Jobs</div><div style={{fontSize:12,color:C.muted,marginTop:1}}>{filteredJobs.length} of {jobs.length}</div></div>
              <button onClick={()=>setScreen("booking")} style={{background:C.blue,border:"none",borderRadius:9,padding:"8px 14px",fontSize:12,fontWeight:700,color:"white",cursor:"pointer",fontFamily:F}}>+ New</button>
            </div>
            <div style={{display:"flex",gap:6,padding:"10px 16px 4px",overflowX:"auto"}}>
              {[["all","All"],["active","Active"],["pickup","Pickup"],["overdue","Overdue"],["completed","Done"]].map(([v,l])=>(
                <button key={v} style={{background:filterStatus===v?C.blue:C.white,border:`1px solid ${filterStatus===v?C.blue:C.border}`,borderRadius:8,padding:"7px 13px",fontSize:11,fontWeight:700,color:filterStatus===v?"white":C.muted,cursor:"pointer",whiteSpace:"nowrap",fontFamily:F}} onClick={()=>setFilter(v)}>{l}</button>
              ))}
            </div>
            <div style={{height:6}}/>
            {filteredJobs.length===0&&<div style={{textAlign:"center",padding:"40px 20px",color:C.muted,fontSize:14}}>No jobs</div>}
            {filteredJobs.map(bin=>{
              const cfg=STATUS_CFG[bin.status];const r=ratings[bin.customer];const isBurn=r?.tags?.includes("Burn List");
              return(
                <div key={bin.id} style={{...g.card,margin:"0 16px 8px",cursor:"pointer",borderLeft:isBurn?"3px solid #ef4444":"none"}}>
                  <div style={{padding:"13px 14px",display:"flex",alignItems:"center",gap:12}} onClick={()=>setViewBinId(bin.id)}>
                    <div style={{width:40,height:40,borderRadius:10,background:isBurn?"#1f0000":cfg.badge,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>{isBurn?"🚫":"🗑"}</div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:14,fontWeight:700,display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}>
                        {bin.customer}
                        {r?.rating>0&&<Stars rating={r.rating} size={11}/>}
                        {!bin.paid&&bin.status!=="completed"&&<span style={{background:C.redSoft,color:C.red,borderRadius:4,padding:"1px 5px",fontSize:9,fontWeight:700}}>Unpaid</span>}
                        {!bin.signature&&bin.status==="active"&&<span style={{background:C.amberSoft,color:C.amber,borderRadius:4,padding:"1px 5px",fontSize:9,fontWeight:700}}>Unsigned</span>}
                        {bin.photos?.length>0&&<span style={{background:C.blueSoft,color:C.blue,borderRadius:4,padding:"1px 5px",fontSize:9,fontWeight:700}}>📷{bin.photos.length}</span>}
                      </div>
                      <div style={{fontSize:11,color:C.muted,marginTop:2}}>{bin.suburb} · {bin.size} · Day {bin.daysOut}</div>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4}}>
                      <span style={g.badge(bin.status)}>{cfg.label}</span>
                      <span style={{fontSize:11,color:C.muted,fontWeight:600}}>${bin.price}</span>
                    </div>
                  </div>
                  <div style={{borderTop:`1px solid ${C.border}`,padding:"9px 14px",display:"flex",gap:6}}>
                    <a href={`tel:${bin.phone}`} onClick={e=>e.stopPropagation()} style={{flex:1,background:C.bg,border:`1px solid ${C.border}`,borderRadius:7,padding:"8px 0",fontSize:10,fontWeight:700,color:C.slate,textAlign:"center",textDecoration:"none",fontFamily:F}}>📞 Call</a>
                    <a href={`sms:${bin.phone}?body=${encodeURIComponent(`Hi ${bin.customer}, Reece from Rapid Skips is on his way — ETA 20 mins. 🚛 0402 742 445`)}`} onClick={e=>{e.stopPropagation();updateJob(bin.id,{onMyWaySent:true});}} style={{flex:1,background:C.amberSoft,border:`1px solid ${C.amberBorder}`,borderRadius:7,padding:"8px 0",fontSize:10,fontWeight:700,color:C.amber,textAlign:"center",textDecoration:"none",fontFamily:F}}>🚛 OMW</a>
                    <button onClick={e=>{e.stopPropagation();setViewInvBin(bin);}} style={{flex:1,background:C.bg,border:`1px solid ${C.border}`,borderRadius:7,padding:"8px 0",fontSize:10,fontWeight:700,color:C.slate,cursor:"pointer",fontFamily:F}}>🧾 Inv</button>
                    <button onClick={e=>{e.stopPropagation();setViewBinId(bin.id);}} style={{flex:2,background:C.blue,border:"none",borderRadius:7,padding:"8px 0",fontSize:10,fontWeight:700,color:"white",cursor:"pointer",fontFamily:F}}>Open →</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {screen==="fleet"&&<InventoryScreen inventory={inventory} onUpdateInventory={updateInventory}/>}
        {screen==="ratings"&&<RatingsScreen jobs={jobs} ratings={ratings} onUpdateRating={updateRating}/>}
        {screen==="reports"&&<ReportsScreen jobs={jobs}/>}
        {screen==="setup"&&<SetupGuide/>}

        {/* DB error banner */}
        {dbError&&(
          <div style={{position:"fixed",bottom:72,left:"50%",transform:"translateX(-50%)",background:"#7f1d1d",color:"white",borderRadius:10,padding:"10px 16px",fontSize:12,fontWeight:600,zIndex:200,maxWidth:380,textAlign:"center",boxShadow:"0 4px 12px rgba(0,0,0,0.3)"}}>
            ⚠ Database connection failed — running in demo mode<br/>
            <span style={{fontSize:11,opacity:0.8}}>Tap Settings to configure Supabase</span>
          </div>
        )}

        <nav style={g.nav}>
          {NAV.map(n=>(
            <button key={n.id} style={g.navBtn(screen===n.id)} onClick={()=>setScreen(n.id)}>
              <span style={{fontSize:n.id==="booking"?20:16,lineHeight:1}}>{n.icon}</span>
              {n.label}
            </button>
          ))}
          {!IS_CONFIGURED&&(
            <button style={g.navBtn(screen==="setup")} onClick={()=>setScreen("setup")}>
              <span style={{fontSize:16,lineHeight:1}}>⚙</span>
              Setup
            </button>
          )}
        </nav>
      </div>
    </>
  );
}
