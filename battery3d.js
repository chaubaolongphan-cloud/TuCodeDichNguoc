window.BatteryRenderer = (function () {
  var labelCanvas = document.createElement("canvas");
  labelCanvas.width = 2048;
  labelCanvas.height = 1024;
  var lctx = labelCanvas.getContext("2d");

  var grainPattern = null;

  function ensureGrain() {
    if (grainPattern) return grainPattern;
    var gCanvas = document.createElement("canvas");
    gCanvas.width = 160;
    gCanvas.height = 160;
    var gx = gCanvas.getContext("2d");
    var img = gx.createImageData(160, 160);
    var d = img.data;
    for (var i = 0; d.length > i; i += 4) {
      var v = 115 + Math.floor(Math.random() * 30);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 14;
    }
    gx.putImageData(img, 0, 0);
    grainPattern = lctx.createPattern(gCanvas, "repeat");
    return grainPattern;
  }

  function drawQR(g, x, y, size, seed) {
    var n = 21;
    var q = 2;
    var step = size / (n + q * 2);
    g.fillStyle = "#f8fafc";
    g.fillRect(x, y, size, size);

    function finder(fx, fy) {
      g.fillStyle = "#090d14";
      g.fillRect(x + (q + fx) * step, y + (q + fy) * step, 7 * step, 7 * step);
      g.fillStyle = "#f8fafc";
      g.fillRect(x + (q + fx + 1) * step, y + (q + fy + 1) * step, 5 * step, 5 * step);
      g.fillStyle = "#090d14";
      g.fillRect(x + (q + fx + 2) * step, y + (q + fy + 2) * step, 3 * step, 3 * step);
    }

    finder(0, 0);
    finder(n - 7, 0);
    finder(0, n - 7);

    var h = 2166136261;
    for (var i = 0; seed.length > i; i++) {
      h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
    }

    g.fillStyle = "#090d14";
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

  function buildLabel(state) {
    var w = labelCanvas.width;
    var h = labelCanvas.height;

    var grad = lctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, state.c.top);
    grad.addColorStop(0.55, state.c.top);
    grad.addColorStop(1, state.c.bot);
    lctx.fillStyle = grad;
    lctx.fillRect(0, 0, w, h);

    /* Dải cổ phân cực và viền đáy ép nhiệt */
    lctx.fillStyle = state.c.band;
    lctx.fillRect(0, 0, w, 114);
    lctx.fillStyle = "rgba(0,0,0,0.34)";
    lctx.fillRect(0, 114, w, 14);
    lctx.fillStyle = "rgba(255,255,255,0.22)";
    lctx.fillRect(0, 128, w, 4);
    lctx.fillStyle = "rgba(0,0,0,0.38)";
    lctx.fillRect(0, h - 56, w, 56);

    [512, 1536].forEach(function (cx) {
      var left = cx - 295;

      lctx.fillStyle = "#0f172a";
      lctx.font = "800 54px system-ui, sans-serif";
      lctx.fillText("+   POSITIVE", left, 78);

      lctx.fillStyle = "rgba(0,0,0,0.25)";
      lctx.font = "800 72px system-ui, sans-serif";
      lctx.fillText(state.codeLabel, left + 2, 313);
      lctx.fillStyle = "#ffffff";
      lctx.fillText(state.codeLabel, left, 310);

      lctx.fillStyle = "#f1f5f9";
      lctx.font = "700 54px ui-monospace, monospace";
      lctx.fillText(state.cellV.toFixed(2) + "V  " + state.cellMah + "mAh", left, 405);

      lctx.fillStyle = "rgba(226,232,240,0.92)";
      lctx.font = "600 35px ui-monospace, monospace";
      lctx.fillText(state.a.short + " / " + state.e.short + " / " + state.c.short + " · " + state.whKg + " Wh/kg", left, 476);

      lctx.strokeStyle = "rgba(255,255,255,0.9)";
      lctx.lineWidth = 5;
      lctx.strokeRect(left, 560, 392, 198);
      lctx.fillStyle = "#ffffff";
      lctx.font = "700 26px system-ui, sans-serif";
      lctx.fillText("CAUTION", left + 22, 608);
      lctx.font = "600 22px system-ui, sans-serif";
      lctx.fillText("DO NOT SHORT CIRCUIT", left + 22, 652);
      lctx.fillText("DO NOT CRUSH OR HEAT", left + 22, 690);
      lctx.fillText("USE SPECIFIED CHARGER", left + 22, 728);

      drawQR(lctx, left + 414, 560, 198, state.codeLabel + "-" + state.cellV + "-" + state.cellMah);
    });

    /* Lớp hạt vi nhám PVC để màng co không bị bệt như nhựa phẳng */
    lctx.fillStyle = ensureGrain();
    lctx.fillRect(0, 0, w, h);
  }

  function wrap(v) {
    return ((v % 1) + 1) % 1;
  }

  function drawStudioBackdrop(ctx, w, h, cx, botY, rx, ry, state, loadActive) {
    var bg = ctx.createRadialGradient(cx - rx * 0.6, h * 0.24, 20, cx, h * 0.5, Math.max(w, h) * 0.78);
    bg.addColorStop(0, "#243247");
    bg.addColorStop(0.45, "#0d1420");
    bg.addColorStop(1, "#05080d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    /* Mặt bàn kính mờ studio */
    var horizon = botY - 8;
    var floorGrad = ctx.createLinearGradient(0, horizon, 0, h);
    floorGrad.addColorStop(0, "rgba(18, 26, 38, 0.72)");
    floorGrad.addColorStop(0.22, "rgba(10, 14, 21, 0.94)");
    floorGrad.addColorStop(1, "#040609");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, horizon, w, h - horizon);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(w, horizon);
    ctx.stroke();

    /* Bóng phản chiếu mờ của thân pin xuống mặt bàn */
    var refl = ctx.createLinearGradient(0, botY + 2, 0, botY + 76);
    refl.addColorStop(0, state.c.bot);
    refl.addColorStop(1, "rgba(4,6,9,0)");
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = refl;
    ctx.beginPath();
    ctx.roundRect(cx - rx * 0.96, botY + 2, rx * 1.92, 68, 14);
    ctx.fill();
    ctx.restore();

    /* Bóng tiếp xúc (contact shadow + ambient occlusion) */
    var ao = ctx.createRadialGradient(cx + 8, botY + 8, rx * 0.15, cx + 10, botY + 12, rx * 2.05);
    ao.addColorStop(0, "rgba(0,0,0,0.92)");
    ao.addColorStop(0.38, "rgba(0,0,0,0.58)");
    ao.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = ao;
    ctx.beginPath();
    ctx.ellipse(cx + 10, botY + 12, rx * 2.05, ry * 1.85 + 14, 0, 0, Math.PI * 2);
    ctx.fill();

    /* Ánh nhiệt nhẹ khi bật xả tải hoặc cảnh báo quá nhiệt */
    if (loadActive || state.level === "danger") {
      var glow = ctx.createRadialGradient(cx, botY - 115, rx * 0.25, cx, botY - 115, rx * 2.4);
      if (state.level === "danger") {
        glow.addColorStop(0, "rgba(239, 68, 68, 0.28)");
      } else {
        glow.addColorStop(0, "rgba(56, 189, 248, " + Math.min(0.24, 0.08 + state.loadPerP * 0.008).toFixed(3) + ")");
      }
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function drawJellyRoll(ctx, cx, topY, botY, rx, ry) {
    var coreTop = topY + 26;
    var coreH = botY - topY - 30;
    var cg = ctx.createLinearGradient(cx - rx * 0.86, 0, cx + rx * 0.86, 0);
    cg.addColorStop(0, "#1f1610");
    cg.addColorStop(0.22, "#92400e");
    cg.addColorStop(0.4, "#f59e0b");
    cg.addColorStop(0.68, "#78350f");
    cg.addColorStop(1, "#18181b");
    ctx.fillStyle = cg;
    ctx.fillRect(cx - rx * 0.86, coreTop, rx * 1.72, coreH);

    ctx.save();
    ctx.translate(cx, coreTop);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.arc(0, 0, rx * 0.86, 0, Math.PI * 2);
    ctx.fill();

    for (var rg = 9; rg >= 1; rg--) {
      ctx.beginPath();
      ctx.arc(0, 0, rx * rg * 0.088, 0, Math.PI * 2);
      ctx.strokeStyle = rg % 3 === 0 ? "#e2e8f0" : (rg % 2 === 0 ? "#d97706" : "#64748b");
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  function render(ctx, w, h, state, opts) {
    ctx.clearRect(0, 0, w, h);

    var cx = w * 0.5;
    var bodyH = 250;
    var rx = 74 + (state.massG - 15) * 0.085;
    var ry = rx * opts.tilt;
    var topY = h * 0.5 - bodyH * 0.44;
    var botY = topY + bodyH;

    drawStudioBackdrop(ctx, w, h, cx, botY, rx, ry, state, opts.loadActive);

    var shift = opts.openLerp * 112;
    if (opts.openLerp > 0.02) {
      drawJellyRoll(ctx, cx, topY, botY, rx, ry);
    }

    var sTop = topY - shift;
    var sBot = botY - shift * 0.5;
    var cylH = sBot - sTop;
    var tw = labelCanvas.width;
    var th = labelCanvas.height;
    var centerU = 0.25 + opts.spinAngle / (Math.PI * 2);

    /* Render từng cột pixel theo đường cong trụ + ánh sáng 3 điểm (Key + Softbox + Rim) */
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
      var nz = Math.cos(t0);
      var dy = sTop + nz * ry;

      ctx.drawImage(labelCanvas, sx, 0, sw, th, px, dy, 1.35, cylH);

      /* Tối dần sang bên phải (ngược hướng đèn chính bên trái) */
      var keyDot = Math.max(0, -nx * 0.52 + nz * 0.85);
      var shadowAlpha = (1 - Math.pow(keyDot, 0.88)) * 0.68;
      ctx.fillStyle = "rgba(3, 6, 12, " + shadowAlpha.toFixed(3) + ")";
      ctx.fillRect(px, dy, 1.35, cylH);

      /* Dải đèn softbox phản chiếu dọc thân màng co bóng mờ */
      var softbox = Math.exp(-Math.pow((nx + 0.36) / 0.13, 2)) * 0.29;
      if (softbox > 0.006) {
        ctx.fillStyle = "rgba(241, 248, 255, " + softbox.toFixed(3) + ")";
        ctx.fillRect(px, dy, 1.35, cylH);
      }

      /* Đường highlight mảnh sắc nét (clearcoat) */
      var clearCoat = Math.exp(-Math.pow((nx + 0.27) / 0.025, 2)) * 0.24;
      if (clearCoat > 0.008) {
        ctx.fillStyle = "rgba(255, 255, 255, " + clearCoat.toFixed(3) + ")";
ctx.fillRect(px, dy, 1.35, cylH);
}
/* Đèn viền xanh lạnh (rim light) tách mép phải khỏi nền tối */
var rim = Math.pow(Math.max(0, (nx - 0.68) / 0.32), 2.1) * 0.34;
if (rim > 0.008) {
ctx.fillStyle = "rgba(125, 211, 252, " + rim.toFixed(3) + ")";
ctx.fillRect(px, dy, 1.35, cylH);
}
/* Rãnh dập cổ (crimp groove) có gờ tối trên và gờ bắt sáng dưới */
ctx.fillStyle = "rgba(5, 9, 18, 0.64)";
ctx.fillRect(px, dy + 27, 1.35, 5);
ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
ctx.fillRect(px, dy + 32, 1.35, 2);
}
/* Vành thép đáy mạ niken có gradient kim loại ngang */
var botRim = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
botRim.addColorStop(0, "#475569");
botRim.addColorStop(0.28, "#f8fafc");
botRim.addColorStop(0.65, "#94a3b8");
botRim.addColorStop(1, "#334155");
ctx.beginPath();
ctx.ellipse(cx, sBot, rx, ry, 0, 0, Math.PI);
ctx.strokeStyle = botRim;
ctx.lineWidth = 4.5;
ctx.stroke();
/* Đỉnh cell: mép màng co bo tròn + vòng đệm cách điện trắng + bóng đổ trong */
var topSleeve = ctx.createLinearGradient(cx - rx, sTop - ry, cx + rx, sTop + ry);
topSleeve.addColorStop(0, "#e2e8f0");
topSleeve.addColorStop(0.2, state.c.top);
topSleeve.addColorStop(1, state.c.bot);
ctx.fillStyle = topSleeve;
ctx.beginPath();
ctx.ellipse(cx, sTop, rx, ry, 0, 0, Math.PI * 2);
ctx.fill();
ctx.fillStyle = "#eef2f6";
ctx.beginPath();
ctx.ellipse(cx, sTop, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
ctx.fill();
ctx.strokeStyle = "rgba(15, 23, 42, 0.25)";
ctx.lineWidth = 2;
ctx.stroke();
/* 3 khe thoát khí an toàn quanh đĩa cực dương */
ctx.fillStyle = "#111827";
for (var v = 0; 3 > v; v++) {
var va = -opts.spinAngle * Math.PI * 2 + (v * Math.PI * 2) / 3;
ctx.beginPath();
ctx.ellipse(
cx + Math.cos(va) * rx * 0.62,
sTop + Math.sin(va) * ry * 0.62,
5.2,
Math.max(2, 5.2 * opts.tilt),
0,
0,
Math.PI * 2
);
ctx.fill();
}
/* Nút cực dương thép mạ niken có bóng đổ lên vòng đệm + phay xước đồng tâm */
var capRx = rx * 0.34;
var capRy = ry * 0.34;
var capH = 12;
ctx.fillStyle = "rgba(15, 23, 42, 0.38)";
ctx.beginPath();
ctx.ellipse(cx + 3, sTop + 2.5, capRx * 1.12, capRy * 1.12, 0, 0, Math.PI * 2);
ctx.fill();
var capSide = ctx.createLinearGradient(cx - capRx, 0, cx + capRx, 0);
capSide.addColorStop(0, "#334155");
capSide.addColorStop(0.26, "#ffffff");
capSide.addColorStop(0.55, "#94a3b8");
capSide.addColorStop(0.84, "#1e293b");
capSide.addColorStop(1, "#64748b");
ctx.fillStyle = capSide;
ctx.beginPath();
ctx.ellipse(cx, sTop, capRx, capRy, 0, 0, Math.PI);
ctx.lineTo(cx - capRx, sTop - capH);
ctx.ellipse(cx, sTop - capH, capRx, capRy, 0, Math.PI, 0, true);
ctx.closePath();
ctx.fill();
var capTop = ctx.createLinearGradient(cx - capRx, sTop - capH - capRy, cx + capRx, sTop - capH + capRy);
capTop.addColorStop(0, "#ffffff");
capTop.addColorStop(0.45, "#cbd5e1");
capTop.addColorStop(1, "#64748b");
ctx.fillStyle = capTop;
ctx.beginPath();
ctx.ellipse(cx, sTop - capH, capRx, capRy, 0, 0, Math.PI * 2);
ctx.fill();
ctx.strokeStyle = "rgba(255,255,255,0.45)";
ctx.lineWidth = 0.8;
ctx.beginPath();
ctx.ellipse(cx, sTop - capH, capRx * 0.65, capRy * 0.65, 0, 0, Math.PI * 2);
ctx.stroke();
}
return {
buildLabel: buildLabel,
render: render
};
})();

