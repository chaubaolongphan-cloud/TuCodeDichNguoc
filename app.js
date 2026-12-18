var ANODES = {
  zn: { name: "Kẽm (Zn)", short: "Zn", potential: -0.76, family: "aqueous", capFactor: 0.75 },
  mh: { name: "Hợp kim hút Hydro (MH)", short: "MH", potential: -0.83, family: "alkaline", capFactor: 1.0 },
  graphite: { name: "Than chì (Graphite)", short: "C6", potential: -2.90, family: "lithium", capFactor: 1.25 },
  siGraphite: { name: "Silicon - Than chì (Si/C)", short: "Si/C", potential: -2.95, family: "lithium", capFactor: 1.55 },
  liMetal: { name: "Lithium kim loại (Li)", short: "Li", potential: -3.04, family: "lithium", capFactor: 1.85 }
};

var ELECTROLYTES = {
  nh4cl: { name: "Muối NH4Cl / ZnCl2 (pin thường)", short: "NH4Cl", family: "aqueous", esr: 0.35 },
  koh: { name: "Dung dịch kiềm KOH", short: "KOH", family: "alkaline", esr: 0.14 },
  lipf6: { name: "Dung môi hữu cơ LiPF6", short: "LiPF6", family: "lithium", esr: 0.042 },
  solidCeramic: { name: "Gốm thể rắn LLZO", short: "LLZO", family: "lithium", esr: 0.058 }
};

var CATHODES = {
  mno2_c: { name: "MnO2 + Bột than", short: "Zn-C", potential: 0.74, family: "aqueous", whKg: 65, top: "#1d4ed8", bot: "#1e3a8a", band: "#e2e8f0", code: "R6 AA HEAVY DUTY" },
  mno2_alk: { name: "MnO2 tinh khiết (Alkaline)", short: "ALK", potential: 0.76, family: "alkaline", whKg: 115, top: "#b45309", bot: "#111827", band: "#f59e0b", code: "LR6 ALKALINE" },
  niooh: { name: "Niken Oxyhydroxide (NiOOH)", short: "NiMH", potential: 0.37, family: "alkaline", whKg: 90, top: "#047857", bot: "#064e3b", band: "#a7f3d0", code: "HR6 Ni-MH" },
  lfp: { name: "Sắt Photphat (LiFePO4)", short: "LFP", potential: 0.30, family: "lithium", whKg: 165, top: "#0284c7", bot: "#0369a1", band: "#e0f2fe", code: "IFR32700 LiFePO4" },
  nmc: { name: "Niken Mangan Coban (NMC 811)", short: "NMC", potential: 0.80, family: "lithium", whKg: 265, top: "#15803d", bot: "#14532d", band: "#dcfce7", code: "INR21700-50S" }
};

var PRESETS = {
  zincCarbon: { anode: "zn", electrolyte: "nh4cl", cathode: "mno2_c", s: 1, p: 1, mass: 18 },
  alkaline: { anode: "zn", electrolyte: "koh", cathode: "mno2_alk", s: 1, p: 1, mass: 24 },
  nimh: { anode: "mh", electrolyte: "koh", cathode: "niooh", s: 1, p: 1, mass: 28 },
  lfp: { anode: "graphite", electrolyte: "lipf6", cathode: "lfp", s: 1, p: 1, mass: 140 },
  nmc: { anode: "graphite", electrolyte: "lipf6", cathode: "nmc", s: 1, p: 1, mass: 68 },
  solid: { anode: "liMetal", electrolyte: "solidCeramic", cathode: "nmc", s: 1, p: 1, mass: 62 }
};

function getEl(id) {
  return document.getElementById(id);
}

function fillSelect(el, dict) {
  el.innerHTML = "";
  Object.keys(dict).forEach(function (k) {
    var opt = document.createElement("option");
    opt.value = k;
    opt.textContent = dict[k].name;
    el.appendChild(opt);
  });
}

fillSelect(getEl("anode"), ANODES);
fillSelect(getEl("electrolyte"), ELECTROLYTES);
fillSelect(getEl("cathode"), CATHODES);

var savedPacks = [];
var loadActive = false;
var opened = false;
var openLerp = 0;
var autoSpin = false;
var spinAngle = 0;
var tilt = 0.25;
var dragging = false;
var lastX = 0;
var lastY = 0;

function fmtV(v) {
  return v >= 1000 ? (v / 1000).toFixed(2) + " kV" : v.toFixed(2) + " V";
}

function fmtWh(w) {
  if (w >= 1000000) return (w / 1000000).toFixed(2) + " MWh";
  return w >= 1000 ? (w / 1000).toFixed(2) + " kWh" : w.toFixed(1) + " Wh";
}

function computeState() {
  var aId = getEl("anode").value;
  var eId = getEl("electrolyte").value;
  var cId = getEl("cathode").value;
  var a = ANODES[aId];
  var e = ELECTROLYTES[eId];
  var c = CATHODES[cId];
  var s = Math.max(1, Math.min(10000, parseInt(getEl("series").value, 10) || 1));
  var p = Math.max(1, Math.min(10000, parseInt(getEl("parallel").value, 10) || 1));
  var massG = parseFloat(getEl("mass").value);
  var loadPerP = parseFloat(getEl("load").value);

  var cellV = Math.max(0.2, Number((c.potential - a.potential).toFixed(2)));
  var isLi = a.family === "lithium" || c.family === "lithium";
  var badWater = isLi && e.family !== "lithium";
  var badOrg = !isLi && e.family === "lithium";
  var dendrite = aId === "liMetal" && eId === "lipf6";
  var whKg = Math.round(c.whKg * a.capFactor * (badWater ? 0.25 : 1));
  var cellWh = (massG / 1000) * whKg;
  var cellAh = cellWh / cellV;
  var heatW = loadActive ? (loadPerP * loadPerP * e.esr) : 0;
  var tempC = 27 + heatW * (42 / (massG / 25)) + (dendrite && loadActive ? 36 : 0) + (badWater ? 62 : 0);

  var level = "ok";
  var msg = "PASS · HỆ HÓA HỌC ỔN ĐỊNH. KÉO CHUỘT XOAY 360° HOẶC MỞ VỎ XEM LÕI.";
  if (badWater) {
    level = "danger";
    msg = "FAULT · ĐIỆN CỰC LITHIUM GẶP DUNG DỊCH NƯỚC. ĐỔI SANG LiPF6 HOẶC LLZO.";
  } else if (dendrite) {
    level = "danger";
    msg = "FAULT · Li KIM LOẠI + LiPF6 LỎNG DỄ MỌC DENDRITE. ĐỔI SANG LLZO.";
  } else if (badOrg) {
    level = "warn";
    msg = "WARN · ĐIỆN CỰC GỐC NƯỚC DÙNG LiPF6 LÀM TĂNG NỘI TRỞ.";
  } else if (tempC >= 70) {
    level = "danger";
    msg = "OVERTEMP " + tempC.toFixed(0) + " C · TĂNG NHÁNH SONG SONG (P) HOẶC GIẢM DÒNG.";
  } else if (tempC >= 50) {
    level = "warn";
    msg = "TEMP HIGH " + tempC.toFixed(0) + " C · NÊN CHIA TẢI THÊM NHÁNH P.";
  }

  var codeLabel = (aId === "liMetal" && eId === "solidCeramic") ? "SSB21700 SOLID" : c.code;
  return {
    a: a,
    e: e,
    c: c,
    s: s,
    p: p,
    massG: massG,
    loadPerP: loadPerP,
    cellV: cellV,
    cellMah: Math.round(cellAh * 1000),
    packV: cellV * s,
    packAh: cellAh * p,
    packWh: cellWh * s * p,
    whKg: whKg,
    tempC: tempC,
    level: level,
    msg: msg,
    codeLabel: codeLabel
  };
}

var state = computeState();

function drawQR(g, x, y, size, seed) {
  var n = 21;
  var q = 2;
  var step = size / (n + q * 2);
  g.fillStyle = "#fff";
  g.fillRect(x, y, size, size);

  function finder(fx, fy) {
    g.fillStyle = "#0b0f17";
    g.fillRect(x + (q + fx) * step, y + (q + fy) * step, 7 * step, 7 * step);
    g.fillStyle = "#fff";
    g.fillRect(x + (q + fx + 1) * step, y + (q + fy + 1) * step, 5 * step, 5 * step);
    g.fillStyle = "#0b0f17";
    g.fillRect(x + (q + fx + 2) * step, y + (q + fy + 2) * step, 3 * step, 3 * step);
  }

  finder(0, 0);
  finder(n - 7, 0);
  finder(0, n - 7);

  var h = 2166136261;
  for (var i = 0; seed.length > i; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  }

  g.fillStyle = "#0b0f17";
  for (var r = 0; n > r; r++) {
    for (var c = 0; n > c; c++) {
      if ((8 > r && 8 > c) || (8 > r && c >= n - 8) || (r >= n - 8 && 8 > c)) continue;
      var dark = r === 6
        ? c % 2 === 0
        : c === 6
          ? r % 2 === 0
          : (r === n - 8 && c === 8)
            ? true
            : (((Math.imul((r * 31 + c * 17) ^ h, 2654435761) >>> 28) & 1) === 1);
      if (dark) {
        g.fillRect(
          Math.floor(x + (q + c) * step),
          Math.floor(y + (q + r) * step),
          Math.ceil(step),
          Math.ceil(step)
        );
      }
    }
  }
}

var labelCanvas = document.createElement("canvas");
labelCanvas.width = 2048;
labelCanvas.height = 1024;
var lctx = labelCanvas.getContext("2d");

function buildLabel() {
  var w = labelCanvas.width;
  var h = labelCanvas.height;
  var grad = lctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, state.c.top);
  grad.addColorStop(0.58, state.c.top);
  grad.addColorStop(1, state.c.bot);
  lctx.fillStyle = grad;
  lctx.fillRect(0, 0, w, h);

  lctx.fillStyle = state.c.band;
  lctx.fillRect(0, 0, w, 112);
  lctx.fillStyle = "rgba(0,0,0,0.24)";
  lctx.fillRect(0, 112, w, 12);
  lctx.fillRect(0, h - 54, w, 54);

  [512, 1536].forEach(function (cx) {
    var left = cx - 290;
    lctx.fillStyle = "#0f172a";
    lctx.font = "800 54px system-ui, sans-serif";
    lctx.fillText("+   POSITIVE", left, 76);

    lctx.fillStyle = "#fff";
    lctx.font = "800 72px system-ui, sans-serif";
    lctx.fillText(state.codeLabel, left, 310);

    lctx.fillStyle = "#f1f5f9";
    lctx.font = "700 54px ui-monospace, monospace";
    lctx.fillText(state.cellV.toFixed(2) + "V  " + state.cellMah + "mAh", left, 405);

    lctx.fillStyle = "rgba(226,232,240,0.9)";
    lctx.font = "600 36px ui-monospace, monospace";
    lctx.fillText(state.a.short + " / " + state.e.short + " / " + state.c.short + " · " + state.whKg + " Wh/kg", left, 476);

    lctx.strokeStyle = "rgba(255,255,255,0.88)";
    lctx.lineWidth = 5;
    lctx.strokeRect(left, 560, 390, 196);
    lctx.fillStyle = "#fff";
    lctx.font = "700 26px system-ui, sans-serif";
    lctx.fillText("CAUTION", left + 22, 608);
    lctx.font = "600 22px system-ui, sans-serif";
    lctx.fillText("DO NOT SHORT CIRCUIT", left + 22, 652);
    lctx.fillText("DO NOT CRUSH OR HEAT", left + 22, 690);
    lctx.fillText("USE SPECIFIED CHARGER", left + 22, 728);

    drawQR(lctx, left + 412, 560, 196, state.codeLabel + "-" + state.cellV + "-" + state.cellMah);
  });
}

function updateUI() {
  state = computeState();
  buildLabel();
  getEl("massLabel").textContent = state.massG + " g";
  getEl("loadLabel").textContent = state.loadPerP.toFixed(1) + " A";
  getEl("hudModel").textContent = state.codeLabel + " · " + state.cellV.toFixed(2) + "V / " + state.cellMah + "mAh";
  getEl("hudPack").textContent = state.s + "S" + state.p + "P · " + (state.s * state.p).toLocaleString("vi-VN") + " cell";
  getEl("outV").textContent = fmtV(state.packV);
  getEl("outAh").textContent = state.packAh.toFixed(1) + " Ah";
  getEl("outWh").textContent = fmtWh(state.packWh);
  getEl("outTemp").textContent = state.tempC.toFixed(1) + " °C";
  var box = getEl("statusBox");
  box.className = "status " + state.level;
  box.textContent = state.msg;
}

function applyPreset(key) {
  var p = PRESETS[key];
  if (!p) return;
  document.querySelectorAll("[data-preset]").forEach(function (b) {
    b.classList.toggle("on", b.dataset.preset === key);
  });
  getEl("anode").value = p.anode;
  getEl("electrolyte").value = p.electrolyte;
  getEl("cathode").value = p.cathode;
  getEl("series").value = p.s;
  getEl("parallel").value = p.p;
getEl("mass").value = p.mass;
updateUI();
}
function renderSaved() {
var list = getEl("savedList");
list.innerHTML = "";
if (!savedPacks.length) {
list.textContent = '-- CHƯA CÓ BẢN GHI. BẤM "IN PHIẾU MẪU" --';
return;
}
savedPacks.forEach(function (item, idx) {
var row = document.createElement("div");
row.className = "paper-row";
var info = document.createElement("div");
var st = document.createElement("strong");
st.textContent = item.label;
var sp = document.createElement("span");
sp.textContent = item.summary;
info.appendChild(st);
info.appendChild(document.createElement("br"));
info.appendChild(sp);
var del = document.createElement("button");
del.type = "button";
del.className = "del";
del.textContent = "XÓA";
del.addEventListener("click", function () {
savedPacks.splice(idx, 1);
renderSaved();
});
row.appendChild(info);
row.appendChild(del);
list.appendChild(row);
});
}
var canvas = getEl("batteryCanvas");
var ctx = canvas.getContext("2d");
function resize() {
var dpr = window.devicePixelRatio || 1;
canvas.width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
canvas.height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
ctx.imageSmoothingEnabled = true;
ctx.imageSmoothingQuality = "high";
}
resize();
window.addEventListener("resize", resize);
canvas.addEventListener("pointerdown", function (ev) {
dragging = true;
autoSpin = false;
getEl("spinBtn").classList.remove("on");
lastX = ev.clientX;
lastY = ev.clientY;
});
window.addEventListener("pointermove", function (ev) {
if (!dragging) return;
spinAngle -= (ev.clientX - lastX) * 0.008;
tilt = Math.max(0.12, Math.min(0.38, tilt + (ev.clientY - lastY) * 0.0018));
lastX = ev.clientX;
lastY = ev.clientY;
});
window.addEventListener("pointerup", function () {
dragging = false;
});
function wrap(v) {
return ((v % 1) + 1) % 1;
}
var prevTime = performance.now();
function drawFrame(now) {
var dt = Math.min(0.05, (now - prevTime) / 1000);
prevTime = now;
if (autoSpin && !dragging) spinAngle += dt * 0.45;
openLerp += ((opened ? 1 : 0) - openLerp) * Math.min(1, dt * 6);
var w = canvas.clientWidth;
var h = canvas.clientHeight;
ctx.clearRect(0, 0, w, h);
var cx = w * 0.5;
var bodyH = 250;
var rx = 74 + (state.massG - 15) * 0.085;
var ry = rx * tilt;
var topY = h * 0.5 - bodyH * 0.43;
var botY = topY + bodyH;
var sh = ctx.createRadialGradient(cx, botY + 24, rx * 0.2, cx, botY + 24, rx * 1.9);
sh.addColorStop(0, "rgba(0,0,0,0.75)");
sh.addColorStop(1, "rgba(0,0,0,0)");
ctx.fillStyle = sh;
ctx.beginPath();
ctx.ellipse(cx, botY + 24, rx * 1.9, ry * 2 + 16, 0, 0, Math.PI * 2);
ctx.fill();
var shift = openLerp * 112;
if (openLerp > 0.02) {
var cg = ctx.createLinearGradient(cx - rx * 0.86, 0, cx + rx * 0.86, 0);
cg.addColorStop(0, "#4b3621");
cg.addColorStop(0.35, "#d97706");
cg.addColorStop(0.7, "#78350f");
cg.addColorStop(1, "#27272a");
ctx.fillStyle = cg;
ctx.fillRect(cx - rx * 0.86, topY + 26, rx * 1.72, botY - topY - 30);
ctx.save();
ctx.translate(cx, topY + 26);
ctx.scale(1, ry / rx);
ctx.fillStyle = "#1f2937";
ctx.beginPath();
ctx.arc(0, 0, rx * 0.86, 0, Math.PI * 2);
ctx.fill();
for (var rg = 7; rg >= 1; rg--) {
ctx.beginPath();
ctx.arc(0, 0, rx * rg * 0.11, 0, Math.PI * 2);
ctx.strokeStyle = rg % 3 === 0 ? "#f8fafc" : (rg % 2 === 0 ? "#d97706" : "#94a3b8");
ctx.lineWidth = 3;
ctx.stroke();
}
ctx.restore();
}
var sTop = topY - shift;
var sBot = botY - shift * 0.5;
var cylH = sBot - sTop;
var tw = labelCanvas.width;
var th = labelCanvas.height;
var centerU = 0.25 + spinAngle / (Math.PI * 2);
for (var px = Math.floor(cx - rx); Math.ceil(cx + rx) > px; px++) {
var nx = (px - cx) / rx;
if (Math.abs(nx) >= 1) continue;
var t0 = Math.asin(nx);
var t1 = Math.asin(Math.min(1, (px + 1 - cx) / rx));
var u0 = wrap(centerU + t0 / (Math.PI * 2));
var u1 = wrap(centerU + t1 / (Math.PI * 2));
var du = u1 - u0;
if (0 > du) du += 1;
var sx = u0 * tw;
var sw = Math.max(0.5, Math.min(tw - sx, du * tw));
var dy = sTop + Math.cos(t0) * ry;
ctx.drawImage(labelCanvas, sx, 0, sw, th, px, dy, 1.35, cylH);
ctx.fillStyle = "rgba(0,0,0," + ((1 - Math.pow(Math.cos(t0), 0.72)) * 0.65).toFixed(3) + ")";
ctx.fillRect(px, dy, 1.35, cylH);
var spec = Math.exp(-Math.pow((nx + 0.34) / 0.16, 2)) * 0.24;
if (spec > 0.008) {
ctx.fillStyle = "rgba(255,255,255," + spec.toFixed(3) + ")";
ctx.fillRect(px, dy, 1.35, cylH);
}
ctx.fillStyle = "rgba(10,15,26,0.5)";
ctx.fillRect(px, dy + 28, 1.35, 5);
}
ctx.beginPath();
ctx.ellipse(cx, sBot, rx, ry, 0, 0, Math.PI);
ctx.strokeStyle = "#cbd5e1";
ctx.lineWidth = 4;
ctx.stroke();
ctx.fillStyle = state.c.top;
ctx.beginPath();
ctx.ellipse(cx, sTop, rx, ry, 0, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = "#f1f5f9";
ctx.beginPath();
ctx.ellipse(cx, sTop, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = "#1e293b";
for (var v = 0; 3 > v; v++) {
var va = -spinAngle * Math.PI * 2 + (v * Math.PI * 2) / 3;
ctx.beginPath();
ctx.ellipse(
cx + Math.cos(va) * rx * 0.62,
sTop + Math.sin(va) * ry * 0.62,
5,
Math.max(2, 5 * tilt),
0,
0,
Math.PI * 2
);
ctx.fill();
}
var capRx = rx * 0.34;
var capRy = ry * 0.34;
var capH = 11;
var sg = ctx.createLinearGradient(cx - capRx, 0, cx + capRx, 0);
sg.addColorStop(0, "#475569");
sg.addColorStop(0.3, "#f8fafc");
sg.addColorStop(0.65, "#94a3b8");
sg.addColorStop(1, "#334155");
ctx.fillStyle = sg;
ctx.beginPath();
ctx.ellipse(cx, sTop, capRx, capRy, 0, 0, Math.PI);
ctx.lineTo(cx - capRx, sTop - capH);
ctx.ellipse(cx, sTop - capH, capRx, capRy, 0, Math.PI, 0, true);
ctx.closePath();
ctx.fill();
ctx.fillStyle = "#e2e8f0";
ctx.beginPath();
ctx.ellipse(cx, sTop - capH, capRx, capRy, 0, 0, Math.PI * 2);
ctx.fill();
requestAnimationFrame(drawFrame);
}
document.querySelectorAll("[data-preset]").forEach(function (b) {
b.addEventListener("click", function () {
applyPreset(b.dataset.preset);
});
});
["anode", "electrolyte", "cathode", "series", "parallel", "mass", "load"].forEach(function (id) {
getEl(id).addEventListener("input", updateUI);
getEl(id).addEventListener("change", updateUI);
});
getEl("openBtn").addEventListener("click", function () {
opened = !opened;
getEl("openBtn").classList.toggle("on", opened);
getEl("openBtn").textContent = opened ? "ĐÓNG VỎ MÀNG CO" : "MỞ VỎ XEM LÕI";
});
getEl("spinBtn").addEventListener("click", function () {
autoSpin = !autoSpin;
getEl("spinBtn").classList.toggle("on", autoSpin);
});
getEl("loadBtn").addEventListener("click", function () {
loadActive = !loadActive;
getEl("loadBtn").classList.toggle("hot", loadActive);
getEl("loadBtn").textContent = loadActive ? "NGẮT XẢ TẢI" : "BẬT XẢ TẢI";
updateUI();
});
getEl("saveBtn").addEventListener("click", function () {
var st = computeState();
savedPacks.unshift({
label: st.codeLabel + " (" + st.s + "S" + st.p + "P)",
summary: fmtV(st.packV) + " · " + fmtWh(st.packWh) + " · " + st.whKg + " Wh/kg"
});
renderSaved();
});
applyPreset("nmc");
requestAnimationFrame(drawFrame);

