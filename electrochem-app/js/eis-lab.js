/* ════════════════════════════════════════════════════
   EIS Lab — Advanced Impedance Analyzer Module
   ════════════════════════════════════════════════════ */

let eisCharts = {};
let eisSelectedCircuit = 'randles';
let eisSelectedShape = 'semicircle';
let eisImportedConditions = [];

// ── Condition overlay colors ──
const COND_COLORS = [
    { line: '#00d4aa', bg: 'rgba(0,212,170,0.12)' },
    { line: '#0088ff', bg: 'rgba(0,136,255,0.12)' },
    { line: '#ff6b35', bg: 'rgba(255,107,53,0.12)' },
    { line: '#c77dff', bg: 'rgba(199,125,255,0.12)' },
    { line: '#ffb347', bg: 'rgba(255,179,71,0.12)' },
    { line: '#00ff9d', bg: 'rgba(0,255,157,0.12)' },
];

// ══════════════════ EIS MATH ══════════════════
function computeEIS(params) {
    const { Rs, Rct, Cdl, W, alpha, circuit, fmin, fmax } = params;
    const N = 80;
    const freqs = [];
    for (let i = 0; i < N; i++) freqs.push(Math.pow(10, Math.log10(fmin) + i * (Math.log10(fmax) - Math.log10(fmin)) / (N - 1)));

    return freqs.map(f => {
        const w = 2 * Math.PI * f;
        let Zre, Zim;

        if (circuit === 'randles') {
            // Rs + (Cdl || Rct)
            const d = 1 + Math.pow(w * Rct * Cdl, 2);
            Zre = Rs + Rct / d;
            Zim = -w * Rct * Rct * Cdl / d;
        } else if (circuit === 'randles_warburg') {
            // Rs + (Cdl || (Rct + Zw))
            const ZwRe = W / Math.sqrt(w), ZwIm = -W / Math.sqrt(w);
            const ZfRe = Rct + ZwRe, ZfIm = ZwIm;
            const YcRe = 0, YcIm = w * Cdl;
            const YfRe = ZfRe / (ZfRe * ZfRe + ZfIm * ZfIm);
            const YfIm = -ZfIm / (ZfRe * ZfRe + ZfIm * ZfIm);
            const YtRe = YcRe + YfRe, YtIm = YcIm + YfIm;
            const Yd = YtRe * YtRe + YtIm * YtIm;
            Zre = Rs + YtRe / Yd;
            Zim = -YtIm / Yd;
        } else if (circuit === 'cpe') {
            // Rs + (CPE || Rct)
            const n = alpha;
            const ZcpeRe = Math.cos(n * Math.PI / 2) / (Cdl * Math.pow(w, n));
            const ZcpeIm = -Math.sin(n * Math.PI / 2) / (Cdl * Math.pow(w, n));
            // Parallel: 1/Ztotal = 1/Zcpe + 1/Rct
            const YcRe = ZcpeRe / (ZcpeRe * ZcpeRe + ZcpeIm * ZcpeIm);
            const YcIm = -ZcpeIm / (ZcpeRe * ZcpeRe + ZcpeIm * ZcpeIm);
            const YrRe = 1 / Rct, YrIm = 0;
            const YtRe = YcRe + YrRe, YtIm = YcIm + YrIm;
            const Yd = YtRe * YtRe + YtIm * YtIm;
            Zre = Rs + YtRe / Yd;
            Zim = -YtIm / Yd;
        } else if (circuit === 'coating') {
            // Rs + (Cc || (Rpo + (Cdl || Rct)))
            const Cc = params.Cc || Cdl * 0.01;
            const Rpo = params.Rpo || Rct * 0.1;
            // Inner: Cdl || Rct
            const di = 1 + (w * Rct * Cdl) ** 2;
            const ZiRe = Rct / di;
            const ZiIm = -(w * Rct * Rct * Cdl) / di;
            // Rpo + inner
            const ZfRe = Rpo + ZiRe, ZfIm = ZiIm;
            // Cc admittance
            const YccRe = 0, YccIm = w * Cc;
            // Rpo+inner admittance
            const Zfd = ZfRe * ZfRe + ZfIm * ZfIm;
            const YfRe = ZfRe / Zfd, YfIm = -ZfIm / Zfd;
            // Parallel total
            const YtRe = YccRe + YfRe, YtIm = YccIm + YfIm;
            const Yd = YtRe * YtRe + YtIm * YtIm;
            Zre = Rs + YtRe / Yd;
            Zim = -YtIm / Yd;
        } else if (circuit === 'two_rc') {
            // Rs + (R1||C1) + (R2||C2)
            const R1 = Rct, C1 = Cdl;
            const R2 = params.Rct2 || Rct * 0.3;
            const C2 = params.Cdl2 || Cdl * 10;
            const d1 = 1 + (w * R1 * C1) ** 2;
            const d2 = 1 + (w * R2 * C2) ** 2;
            Zre = Rs + R1 / d1 + R2 / d2;
            Zim = -(w * R1 * R1 * C1 / d1 + w * R2 * R2 * C2 / d2);
        } else if (circuit === 'transmission') {
            // Finite-length transmission line: Z = sqrt(r/(jwc)) * coth(L*sqrt(r*jwc))
            const r_l = params.Rpo || Rs * 2;    // distributed resistance per unit length
            const c_l = params.Cdl2 || Cdl * 100; // distributed capacitance per unit length
            const L = params.L || 1.0;
            const gamma_re = -r_l * w * c_l; // (r * jw * c) = -r*w*c + j*0 ... wait
            // gamma^2 = r * jwc => gamma = sqrt(r*jwc)
            // jwc = j*w*c_l, so r*jwc has Re=0, Im=r_l*w*c_l
            // sqrt(j*x) = sqrt(x/2)*(1+j)
            const x = r_l * w * c_l;
            const sqX = Math.sqrt(x / 2);
            const gammaRe = sqX, gammaIm = sqX;
            // Z0 = sqrt(r/(jwc)) = sqrt(r_l/(w*c_l)) * (1-j)/sqrt(2)
            const Z0mag = Math.sqrt(r_l / (w * c_l));
            const Z0Re = Z0mag / Math.sqrt(2), Z0Im = -Z0mag / Math.sqrt(2);
            // coth(gamma*L) approximation for complex arg
            const gLr = gammaRe * L, gLi = gammaIm * L;
            const shRe = Math.sinh(gLr) * Math.cos(gLi), shIm = Math.cosh(gLr) * Math.sin(gLi);
            const chRe = Math.cosh(gLr) * Math.cos(gLi), chIm = Math.sinh(gLr) * Math.sin(gLi);
            // coth = cosh/sinh
            const shD = shRe * shRe + shIm * shIm;
            const cothRe = (chRe * shRe + chIm * shIm) / shD;
            const cothIm = (chIm * shRe - chRe * shIm) / shD;
            // Z = Z0 * coth
            Zre = Rs + (Z0Re * cothRe - Z0Im * cothIm);
            Zim = Z0Re * cothIm + Z0Im * cothRe;
        } else {
            const d = 1 + (w * Rct * Cdl) ** 2;
            Zre = Rs + Rct / d;
            Zim = -w * Rct * Rct * Cdl / d;
        }

        const Zmag = Math.sqrt(Zre * Zre + Zim * Zim);
        const phase = Math.atan2(Zim, Zre) * 180 / Math.PI;
        return { f, Zre, Zim: -Zim, ZimRaw: Zim, Zmag, phase, Yre: Zre / (Zmag * Zmag), Yim: Zim / (Zmag * Zmag) };
    });
}

function deriveParams(inputs) {
    const T = inputs.temperature + 273.15, R_gas = 8.314, F_c = 96485;
    // Rs from electrolyte conductivity
    const condMap = { kcl: 14.9, nacl: 12.6, h2so4: 42, naoh: 24, phosphate: 1.8, fe_redox: 13, custom: 10 };
    const kappa = (condMap[inputs.electrolyte] || 10) * inputs.concentration;
    const Rs = Math.max(1, 1 / (kappa * 0.01));
    // Rct from Butler-Volmer: Rct = RT / (nF * i0)
    // Use current as proxy for exchange current density
    const i0 = Math.max(0.001, Math.abs(inputs.current));
    const Rct = (R_gas * T) / (F_c * i0 * 0.001);
    // Apply potential effect: higher overpotential reduces Rct
    const eta = Math.abs(inputs.potential);
    const potentialFactor = Math.exp(-eta * F_c / (2 * R_gas * T));
    const RctEff = Math.max(10, Rct * potentialFactor);
    // Cdl from material
    const CdlMap = { pt: 20e-6, au: 35e-6, glassy_carbon: 15e-6, ito: 12e-6, stainless: 25e-6, carbon_paste: 50e-6 };
    const Cdl = CdlMap[inputs.material] || 20e-6;
    // Warburg coefficient
    const D = 5e-6;
    const Warb = R_gas * T / (F_c * F_c * Math.sqrt(2) * inputs.concentration * Math.sqrt(D));
    return {
        Rs, Rct: RctEff, Cdl, W: Warb, alpha: 0.85,
        Cc: Cdl * 0.01, Rpo: RctEff * 0.1,
        Rct2: Math.max(5, RctEff * 0.2), Cdl2: Cdl * 8, L: 1.0,
        circuit: inputs.circuit, fmin: inputs.fmin, fmax: inputs.fmax
    };
}


function computeMetrics(params) {
    const Rs = params.Rs, Rct = params.Rct, Cdl = params.Cdl;
    const i_corr = (26e-3 / Rct) * 1000;
    const fc = 1 / (2 * Math.PI * Rct * Cdl);
    return {
        Rs: Rs.toFixed(1), Rct: (Rct / 1000).toFixed(2), Cdl: (Cdl * 1e6).toFixed(2),
        fc: fc.toFixed(2), i_corr: i_corr.toFixed(3), ECSA: (Cdl / 20e-6).toFixed(2),
        sigma: (1 / (Rs * 0.01)).toFixed(3), phase_min: '-45.0',
        Z_total: ((Rs + Rct) / 1000).toFixed(2)
    };
}

// ══════════════════ CHARTING ══════════════════
const AX = (label) => ({
    ticks: { color: '#5a7a99', font: { family: 'Space Mono', size: 10 }, maxTicksLimit: 6 },
    grid: { color: '#1e2d40' }, border: { color: '#1e2d40' },
    title: { display: !!label, text: label, color: '#5a7a99', font: { family: 'Space Mono', size: 10 } }
});
const CDEFS = {
    responsive: true, maintainAspectRatio: false, animation: { duration: 600 },
    plugins: {
        legend: { display: false }, tooltip: {
            backgroundColor: '#161d29', borderColor: '#1e2d40', borderWidth: 1,
            titleColor: '#8ab4cc', bodyColor: '#e0eaf5',
            titleFont: { family: 'Space Mono', size: 10 }, bodyFont: { family: 'Space Mono', size: 11 }
        }
    }
};
const CDEFS_LEGEND = {
    ...CDEFS, plugins: {
        ...CDEFS.plugins, legend: {
            display: true, position: 'top', labels: { color: '#8ab4cc', font: { family: 'Space Mono', size: 10 }, boxWidth: 12, padding: 10 }
        }
    }
};

function destroyEISCharts() { Object.values(eisCharts).forEach(c => { if (c) c.destroy(); }); eisCharts = {}; }

function renderEISCharts(data) {
    destroyEISCharts();
    setTimeout(() => {
        const nCtx = document.getElementById('eis-nyquistChart');
        if (nCtx) eisCharts.nyquist = new Chart(nCtx.getContext('2d'), {
            type: 'scatter', data: {
                datasets: [{
                    data: data.map(d => ({ x: d.Zre, y: d.Zim })),
                    borderColor: '#00d4aa', backgroundColor: 'rgba(0,212,170,0.08)', showLine: true, fill: false,
                    tension: 0.4, pointRadius: 3, pointBackgroundColor: '#00d4aa', borderWidth: 2
                }]
            },
            options: { ...CDEFS, scales: { x: { ...AX("Z' (Ω)"), min: 0 }, y: { ...AX("-Z'' (Ω)"), min: 0 } } }
        });
        const aCtx = document.getElementById('eis-admittanceChart');
        if (aCtx) eisCharts.admittance = new Chart(aCtx.getContext('2d'), {
            type: 'scatter', data: {
                datasets: [{
                    data: data.map(d => ({ x: d.Yre * 1000, y: -d.Yim * 1000 })),
                    borderColor: '#0088ff', backgroundColor: 'rgba(0,136,255,0.08)', showLine: true, fill: false,
                    tension: 0.4, pointRadius: 2, borderWidth: 2, pointBackgroundColor: '#0088ff'
                }]
            },
            options: { ...CDEFS, scales: { x: AX("Y' (mS)"), y: AX("Y'' (mS)") } }
        });
        const bCtx = document.getElementById('eis-bodeMagChart');
        if (bCtx) eisCharts.bodeMag = new Chart(bCtx.getContext('2d'), {
            type: 'line', data: {
                labels: data.map(d => d.f.toExponential(1)),
                datasets: [{
                    data: data.map(d => Math.log10(d.Zmag)), borderColor: '#ff6b35',
                    backgroundColor: 'rgba(255,107,53,0.08)', fill: true, tension: 0.4, pointRadius: 0, borderWidth: 2
                }]
            },
            options: { ...CDEFS, scales: { x: { ...AX('Freq (Hz)'), ticks: { maxTicksLimit: 8, color: '#5a7a99', font: { family: 'Space Mono', size: 9 }, maxRotation: 45 } }, y: AX('log|Z| (Ω)') } }
        });
        const pCtx = document.getElementById('eis-bodePhaseChart');
        if (pCtx) eisCharts.bodePhase = new Chart(pCtx.getContext('2d'), {
            type: 'line', data: {
                labels: data.map(d => d.f.toExponential(1)),
                datasets: [{
                    data: data.map(d => -d.phase), borderColor: '#c77dff',
                    backgroundColor: 'rgba(199,125,255,0.08)', fill: true, tension: 0.4, pointRadius: 0, borderWidth: 2
                }]
            },
            options: { ...CDEFS, scales: { x: { ...AX('Freq (Hz)'), ticks: { maxTicksLimit: 8, color: '#5a7a99', font: { family: 'Space Mono', size: 9 }, maxRotation: 45 } }, y: AX('-Phase (°)') } }
        });
    }, 60);
}

// ══════════════════ CIRCUIT SVGs ══════════════════
const CIRCUIT_SVGS = {
    randles: `<svg viewBox="0 0 400 100" width="100%" height="80"><line x1="10" y1="50" x2="60" y2="50" stroke="#00d4aa" stroke-width="1.5"/><rect x="60" y="42" width="40" height="16" fill="none" stroke="#0088ff" stroke-width="1.5" rx="2"/><text x="80" y="55" text-anchor="middle" fill="#0088ff" font-size="10" font-family="Space Mono">Rs</text><line x1="100" y1="50" x2="130" y2="50" stroke="#00d4aa" stroke-width="1.5"/><line x1="130" y1="50" x2="130" y2="25" stroke="#00d4aa" stroke-width="1.5"/><line x1="130" y1="50" x2="130" y2="75" stroke="#00d4aa" stroke-width="1.5"/><line x1="130" y1="25" x2="250" y2="25" stroke="#00d4aa" stroke-width="1.5"/><line x1="190" y1="15" x2="190" y2="23" stroke="#ff6b35" stroke-width="2"/><line x1="210" y1="15" x2="210" y2="23" stroke="#ff6b35" stroke-width="2"/><text x="200" y="12" text-anchor="middle" fill="#ff6b35" font-size="9" font-family="Space Mono">Cdl</text><line x1="130" y1="75" x2="250" y2="75" stroke="#00d4aa" stroke-width="1.5"/><rect x="165" y="67" width="40" height="16" fill="none" stroke="#c77dff" stroke-width="1.5" rx="2"/><text x="185" y="80" text-anchor="middle" fill="#c77dff" font-size="10" font-family="Space Mono">Rct</text><line x1="250" y1="25" x2="250" y2="75" stroke="#00d4aa" stroke-width="1.5"/><line x1="250" y1="50" x2="390" y2="50" stroke="#00d4aa" stroke-width="1.5"/></svg>`,
    randles_warburg: `<svg viewBox="0 0 400 100" width="100%" height="80"><line x1="10" y1="50" x2="50" y2="50" stroke="#00d4aa" stroke-width="1.5"/><rect x="50" y="42" width="30" height="16" fill="none" stroke="#0088ff" stroke-width="1.5" rx="2"/><text x="65" y="54" text-anchor="middle" fill="#0088ff" font-size="9" font-family="Space Mono">Rs</text><line x1="80" y1="50" x2="100" y2="50" stroke="#00d4aa" stroke-width="1.5"/><line x1="100" y1="50" x2="100" y2="25" stroke="#00d4aa" stroke-width="1.5"/><line x1="100" y1="50" x2="100" y2="75" stroke="#00d4aa" stroke-width="1.5"/><line x1="100" y1="25" x2="260" y2="25" stroke="#00d4aa" stroke-width="1.5"/><text x="180" y="12" text-anchor="middle" fill="#ff6b35" font-size="9" font-family="Space Mono">Cdl</text><line x1="100" y1="75" x2="260" y2="75" stroke="#00d4aa" stroke-width="1.5"/><rect x="120" y="67" width="30" height="14" fill="none" stroke="#c77dff" stroke-width="1.5" rx="2"/><text x="135" y="78" text-anchor="middle" fill="#c77dff" font-size="9" font-family="Space Mono">Rct</text><polyline points="160,75 168,68 176,75 184,68 192,75 200,68 208,75" fill="none" stroke="#ffb347" stroke-width="1.5"/><text x="184" y="92" text-anchor="middle" fill="#ffb347" font-size="9" font-family="Space Mono">Zw</text><line x1="260" y1="25" x2="260" y2="75" stroke="#00d4aa" stroke-width="1.5"/><line x1="260" y1="50" x2="390" y2="50" stroke="#00d4aa" stroke-width="1.5"/></svg>`,
    cpe: `<svg viewBox="0 0 400 100" width="100%" height="80"><line x1="10" y1="50" x2="60" y2="50" stroke="#00d4aa" stroke-width="1.5"/><rect x="60" y="42" width="35" height="16" fill="none" stroke="#0088ff" stroke-width="1.5" rx="2"/><text x="77" y="54" text-anchor="middle" fill="#0088ff" font-size="9" font-family="Space Mono">Rs</text><line x1="95" y1="50" x2="120" y2="50" stroke="#00d4aa" stroke-width="1.5"/><line x1="120" y1="50" x2="120" y2="25" stroke="#00d4aa" stroke-width="1.5"/><line x1="120" y1="50" x2="120" y2="75" stroke="#00d4aa" stroke-width="1.5"/><line x1="120" y1="25" x2="260" y2="25" stroke="#00d4aa" stroke-width="1.5"/><rect x="170" y="18" width="35" height="14" fill="none" stroke="#ff6b35" stroke-width="1.5" rx="2"/><text x="187" y="29" text-anchor="middle" fill="#ff6b35" font-size="9" font-family="Space Mono">CPE</text><line x1="120" y1="75" x2="260" y2="75" stroke="#00d4aa" stroke-width="1.5"/><rect x="160" y="67" width="40" height="16" fill="none" stroke="#c77dff" stroke-width="1.5" rx="2"/><text x="180" y="79" text-anchor="middle" fill="#c77dff" font-size="9" font-family="Space Mono">Rct</text><line x1="260" y1="25" x2="260" y2="75" stroke="#00d4aa" stroke-width="1.5"/><line x1="260" y1="50" x2="390" y2="50" stroke="#00d4aa" stroke-width="1.5"/><text x="200" y="100" text-anchor="middle" fill="#8ab4cc" font-size="9" font-family="Space Mono">α=0.85</text></svg>`,
    coating: `<svg viewBox="0 0 400 100" width="100%" height="80"><text x="200" y="40" text-anchor="middle" fill="#8ab4cc" font-size="11" font-family="Space Mono">Coating Model</text><text x="200" y="58" text-anchor="middle" fill="#5a7a99" font-size="10" font-family="Space Mono">Rs+(Cc‖(Rpo+(Cdl‖Rct)))</text></svg>`,
    two_rc: `<svg viewBox="0 0 400 100" width="100%" height="80"><text x="200" y="40" text-anchor="middle" fill="#8ab4cc" font-size="11" font-family="Space Mono">Two Time Constants</text><text x="200" y="58" text-anchor="middle" fill="#5a7a99" font-size="10" font-family="Space Mono">Rs + (R1‖C1) + (R2‖C2)</text></svg>`,
    transmission: `<svg viewBox="0 0 400 90" width="100%" height="70"><text x="200" y="40" text-anchor="middle" fill="#8ab4cc" font-size="11" font-family="Space Mono">Transmission Line</text><text x="200" y="58" text-anchor="middle" fill="#5a7a99" font-size="10" font-family="Space Mono">Porous Electrode / Supercap</text></svg>`
};

// ══════════════════ RESULTS RENDERING ══════════════════
function renderKPIs(metrics) {
    const kpis = [
        { label: 'Solution Resistance', value: metrics.Rs, unit: 'Ω' },
        { label: 'Charge Transfer Res.', value: metrics.Rct, unit: 'kΩ' },
        { label: 'Double Layer Cap.', value: metrics.Cdl, unit: 'μF/cm²' },
        { label: 'Corrosion Current', value: metrics.i_corr, unit: 'μA/cm²' },
        { label: 'ECSA Factor', value: metrics.ECSA, unit: '×' },
        { label: 'Char. Frequency', value: metrics.fc, unit: 'Hz' },
        { label: 'Min Phase Angle', value: metrics.phase_min, unit: '°' },
        { label: '|Z| Total (LF)', value: metrics.Z_total, unit: 'kΩ' },
    ];
    const el = document.getElementById('eis-kpiCards');
    if (!el) return;
    el.innerHTML = kpis.map((k, i) => `
    <div class="eis-result-card ${i < 2 ? 'highlight' : ''}">
      <div class="eis-rc-label">${k.label.toUpperCase()}</div>
      <div class="eis-rc-value">${k.value}</div>
      <div class="eis-rc-unit">${k.unit}</div>
    </div>`).join('');
}

function renderCircuitDiagram(circuit) {
    const el = document.getElementById('eis-circuitDiagram');
    if (el) el.innerHTML = CIRCUIT_SVGS[circuit] || CIRCUIT_SVGS.randles;
}

function renderParamsTable(params, metrics) {
    const rows = [
        ['Rs', parseFloat(metrics.Rs).toFixed(2), 'Ω', 'Solution Resistance'],
        ['Rct', (params.Rct / 1000).toFixed(3), 'kΩ', 'Charge Transfer Resistance'],
        ['Cdl', (params.Cdl * 1e6).toFixed(2), 'μF', 'Double-Layer Capacitance'],
    ];
    if (params.circuit === 'randles_warburg') rows.push(['σ(W)', params.W.toFixed(3), 'Ω·s⁻½', 'Warburg Coefficient']);
    if (params.circuit === 'cpe') rows.push(['α', '0.85', '—', 'CPE Exponent']);
    const el = document.getElementById('eis-circuitParams');
    if (el) el.innerHTML = `<thead><tr><th>ELEMENT</th><th>VALUE</th><th>UNIT</th><th>DESCRIPTION</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td style="font-family:var(--eis-mono);color:var(--eis-accent)">${r[0]}</td><td class="val">${r[1]}</td><td style="color:var(--eis-muted);font-family:var(--eis-mono);font-size:10px">${r[2]}</td><td style="color:var(--eis-label);font-size:11px">${r[3]}</td></tr>`).join('')}</tbody>`;
}

function renderElectrochemTable(metrics, params) {
    const corrRate = (parseFloat(metrics.i_corr) * 0.0033).toFixed(4);
    const rows = [
        ['Exchange Current Density', (parseFloat(metrics.i_corr) * 0.001).toFixed(4), 'mA/cm²', parseFloat(metrics.i_corr) < 5 ? 'pos' : 'neg'],
        ['Corrosion Current', metrics.i_corr, 'μA/cm²', parseFloat(metrics.i_corr) < 10 ? 'pos' : 'neg'],
        ['Corrosion Rate', corrRate, 'mm/year', parseFloat(corrRate) < 0.01 ? 'pos' : 'neg'],
        ['Surface Resistance', (parseFloat(metrics.Rs) / 0.196).toFixed(2), 'Ω·cm²', 'pos'],
        ['Electrolyte Conductivity', metrics.sigma, 'S/m', parseFloat(metrics.sigma) > 1 ? 'pos' : 'neg'],
        ['ECSA Factor', metrics.ECSA, '×', parseFloat(metrics.ECSA) > 0.8 ? 'pos' : 'neg'],
        ['Relaxation Time', (1 / (2 * Math.PI * parseFloat(metrics.fc))).toFixed(4), 's', 'pos'],
    ];
    const el = document.getElementById('eis-electrochemTable');
    if (el) el.innerHTML = `<thead><tr><th>PROPERTY</th><th>VALUE</th><th>UNIT</th><th>EVAL</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td style="font-size:11px;color:var(--eis-label)">${r[0]}</td><td class="val">${r[1]}</td><td style="color:var(--eis-muted);font-family:var(--eis-mono);font-size:10px">${r[2]}</td><td><span class="eis-tag ${r[3]}">${r[3] === 'pos' ? '✓ GOOD' : '⚠ FLAG'}</span></td></tr>`).join('')}</tbody>`;
}

function renderAILocal(metrics, params, inputs) {
    const el = document.getElementById('eis-aiResponse');
    if (!el) return;
    const circuit = params.circuit;
    const Rs = parseFloat(metrics.Rs), Rct = parseFloat(metrics.Rct) * 1000, icorr = parseFloat(metrics.i_corr);
    el.innerHTML = `
    <strong class="eis-ai-title">Circuit Model Assessment:</strong><br>
    The <span class="eis-ai-hl">${circuit}</span> model is ${eisSelectedShape === 'semicircle' && circuit === 'randles' ? 'well-suited' : 'potentially suitable'} for the observed ${eisSelectedShape} Nyquist shape.
    ${circuit === 'randles' && eisSelectedShape === 'warburg_tail' ? '<br><em style="color:#ffb347">Consider switching to Randles+Warburg for better low-frequency fitting.</em>' : ''}
    <br><br>
    <strong class="eis-ai-title">Surface Condition:</strong><br>
    Rs = <span class="eis-ai-hl">${metrics.Rs} Ω</span> indicates ${Rs < 50 ? 'low electrolyte resistance (good ionic conductivity)' : 'moderate electrolyte resistance'}.
    Rct = <span class="eis-ai-hl">${metrics.Rct} kΩ</span> suggests ${parseFloat(metrics.Rct) > 1 ? 'significant charge transfer barrier — possibly passivated or insulating surface' : 'facile electron transfer kinetics — clean, active surface'}.
    <br><br>
    <strong class="eis-ai-title">Electroactive Ability:</strong><br>
    ECSA factor of <span class="eis-ai-hl">${metrics.ECSA}×</span> ${parseFloat(metrics.ECSA) > 1.5 ? 'indicates enhanced surface area (porous or nanostructured)' : 'suggests a relatively smooth electrode surface'}.
    Cdl = <span class="eis-ai-hl">${metrics.Cdl} μF/cm²</span>.
    <br><br>
    <strong class="eis-ai-title">Corrosion & Resistivity:</strong><br>
    Corrosion current <span class="eis-ai-hl">${metrics.i_corr} μA/cm²</span> — ${icorr < 10 ? 'good corrosion resistance' : 'active corrosion process detected'}.
    <br><br>
    <strong class="eis-ai-title">Recommendations:</strong><br>
    1. ${eisSelectedShape === 'semicircle' ? 'Verify with Kramers-Kronig transform for data consistency' : 'Consider multi-element fitting for complex shapes'}.<br>
    2. Repeat at different DC bias to map potential-dependent Rct.<br>
    3. ${parseFloat(metrics.ECSA) < 0.5 ? 'Surface cleaning or activation may improve ECSA' : 'Monitor long-term stability with repeated measurements'}.`;
}

// ══════════════════ MULTI-CONDITION CHARTS ══════════════════
function renderMultiNyquist(conditions) {
    destroyEISCharts();
    setTimeout(() => {
        const active = conditions.filter(c => c.active);
        const nCtx = document.getElementById('eis-nyquistChart');
        if (nCtx) eisCharts.nyquist = new Chart(nCtx.getContext('2d'), {
            type: 'scatter',
            data: {
                datasets: active.map(c => ({
                    label: c.name, data: c.data.map(d => ({ x: d.Zre, y: d.Zim })),
                    borderColor: c.color.line, backgroundColor: c.color.bg, showLine: true, fill: false,
                    tension: 0.35, pointRadius: 3, pointBackgroundColor: c.color.line, borderWidth: 2
                }))
            },
            options: {
                ...CDEFS_LEGEND, scales: { x: { ...AX("Z' (Ω)"), min: 0 }, y: { ...AX("-Z'' (Ω)"), min: 0 } },
                plugins: {
                    ...CDEFS_LEGEND.plugins, tooltip: {
                        ...CDEFS.plugins.tooltip, callbacks: {
                            label: ctx => `${ctx.dataset.label}: Z'=${ctx.parsed.x.toFixed(1)}Ω  -Z''=${ctx.parsed.y.toFixed(1)}Ω`
                        }
                    }
                }
            }
        });
        const aCtx = document.getElementById('eis-admittanceChart');
        if (aCtx) eisCharts.admittance = new Chart(aCtx.getContext('2d'), {
            type: 'scatter',
            data: {
                datasets: active.map(c => ({
                    label: c.name, data: c.data.map(d => ({ x: d.Yre * 1000, y: d.Yim * 1000 })),
                    borderColor: c.color.line, backgroundColor: c.color.bg, showLine: true, fill: false,
                    tension: 0.35, pointRadius: 2, borderWidth: 2, pointBackgroundColor: c.color.line
                }))
            },
            options: { ...CDEFS_LEGEND, scales: { x: AX("Y' (mS)"), y: AX("Y'' (mS)") } }
        });
        const bCtx = document.getElementById('eis-bodeMagChart');
        if (bCtx) eisCharts.bodeMag = new Chart(bCtx.getContext('2d'), {
            type: 'scatter',
            data: {
                datasets: active.map(c => ({
                    label: c.name, data: c.data.map(d => ({ x: Math.log10(d.f), y: Math.log10(d.Zmag) })),
                    borderColor: c.color.line, backgroundColor: c.color.bg, showLine: true, fill: false,
                    tension: 0.35, pointRadius: 0, borderWidth: 2
                }))
            },
            options: { ...CDEFS_LEGEND, scales: { x: AX('log(Freq) Hz'), y: AX('log|Z| (Ω)') } }
        });
        const pCtx = document.getElementById('eis-bodePhaseChart');
        if (pCtx) eisCharts.bodePhase = new Chart(pCtx.getContext('2d'), {
            type: 'scatter',
            data: {
                datasets: active.map(c => ({
                    label: c.name, data: c.data.map(d => ({ x: Math.log10(d.f), y: -d.phase })),
                    borderColor: c.color.line, backgroundColor: c.color.bg, showLine: true, fill: false,
                    tension: 0.35, pointRadius: 0, borderWidth: 2
                }))
            },
            options: { ...CDEFS_LEGEND, scales: { x: AX('log(Freq) Hz'), y: AX('-Phase (°)') } }
        });
    }, 60);
}

// ══════════════════ EXCEL IMPORT (MULTI-CONDITION) ══════════════════
function handleEISFileUpload(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const data = new Uint8Array(e.target.result);
            const wb = XLSX.read(data, { type: 'array' });
            parseEISWorkbook(wb, file.name);
        } catch (err) {
            const pe = document.getElementById('eis-parseError');
            if (pe) { pe.textContent = '⚠ ' + err.message; pe.style.display = ''; }
        }
    };
    reader.readAsArrayBuffer(file);
}

function parseEISWorkbook(wb, filename) {
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    if (!rows.length) return;

    // Strategy: Row 0 has condition names (e.g. "EIS-COFs", "EIS-bare")
    //           Row 1 has column headers (Zre, |Z|, Frequency)
    //           Data starts from row 2
    //           Groups of 3 columns, possibly separated by blank columns

    // 1) Find the header row (with Zre/Freq keywords)
    let hRow = -1;
    for (let r = 0; r < Math.min(10, rows.length); r++) {
        const row = (rows[r] || []).map(v => String(v || '').toLowerCase().trim());
        const hasZre = row.some(v => v.includes('zre') || v === "z'" || v.includes("z'") || v.includes('real'));
        const hasFreq = row.some(v => v.includes('freq') || v.includes('hz'));
        if (hasZre && hasFreq) { hRow = r; break; }
    }
    if (hRow === -1) {
        const pe = document.getElementById('eis-parseError');
        if (pe) { pe.textContent = '⚠ Could not find headers (Zre, Frequency). Check format.'; pe.style.display = ''; }
        return;
    }

    const nameRow = hRow > 0 ? (rows[hRow - 1] || []) : [];
    const headerRow = (rows[hRow] || []).map(v => String(v || '').toLowerCase().trim());
    const maxCol = headerRow.length;

    // 2) Detect column groups: scan for 3-column blocks with Zre + |Z| + Freq
    const groups = [];
    let col = 0;
    while (col < maxCol) {
        const h = headerRow[col];
        if (!h || h === 'null' || h === 'undefined') { col++; continue; }

        // Try to match a 3-column group starting at col
        const triplet = [];
        for (let offset = 0; offset < 3 && col + offset < maxCol; offset++) {
            triplet.push({ idx: col + offset, label: headerRow[col + offset] || '' });
        }
        if (triplet.length < 3) { col++; continue; }

        const zrI = triplet.findIndex(t => t.label.includes('zre') || t.label.includes("z'") || t.label.includes('real'));
        const fI = triplet.findIndex(t => t.label.includes('freq') || t.label.includes('hz'));
        const zmI = triplet.findIndex(t => t.label.includes('|z|') || t.label.includes('zmag') || t.label.includes('z('));

        if (zrI !== -1 && fI !== -1) {
            // Found a valid group — get condition name from row above
            let condName = '';
            // Check nameRow for a non-empty string at any of these columns
            for (let offset = 0; offset < 3; offset++) {
                const v = nameRow[col + offset];
                if (v && typeof v === 'string' && v.trim().length > 0) { condName = v.trim(); break; }
            }
            if (!condName) condName = `Condition ${groups.length + 1}`;

            groups.push({
                name: condName,
                colZre: triplet[zrI].idx,
                colZmag: zmI !== -1 ? triplet[zmI].idx : -1,
                colFreq: triplet[fI].idx
            });
            col += 3;
        } else {
            col++;
        }
    }

    if (groups.length === 0) {
        const pe = document.getElementById('eis-parseError');
        if (pe) { pe.textContent = '⚠ No valid Zre+Frequency column groups found.'; pe.style.display = ''; }
        return;
    }

    // 3) Extract data for each group
    eisImportedConditions = [];
    for (let gi = 0; gi < groups.length; gi++) {
        const g = groups[gi];
        const dataArr = [];
        for (let r = hRow + 1; r < rows.length; r++) {
            const row = rows[r] || [];
            const freq = parseFloat(row[g.colFreq]), zre = parseFloat(row[g.colZre]);
            if (isNaN(freq) || isNaN(zre)) continue;
            let Zmag = zre, Zim = 0;
            if (g.colZmag !== -1) {
                Zmag = parseFloat(row[g.colZmag]) || zre;
                const sq = Zmag * Zmag - zre * zre;
                Zim = sq > 0 ? Math.sqrt(sq) : 0;
            }
            const phase = Math.atan2(-Zim, zre) * 180 / Math.PI;
            const Ymag2 = Zmag > 0 ? 1 / (Zmag * Zmag) : 0;
            dataArr.push({ f: freq, Zre: zre, Zim, Zmag, phase, Yre: zre * Ymag2, Yim: Zim * Ymag2 });
        }
        dataArr.sort((a, b) => b.f - a.f);
        if (dataArr.length >= 3) {
            eisImportedConditions.push({
                name: g.name, active: true,
                color: COND_COLORS[gi % COND_COLORS.length],
                data: dataArr
            });
        }
    }

    if (eisImportedConditions.length === 0) {
        const pe = document.getElementById('eis-parseError');
        if (pe) { pe.textContent = '⚠ Columns found but no valid data rows.'; pe.style.display = ''; }
        return;
    }

    // 4) Update UI
    const totalPts = eisImportedConditions.reduce((s, c) => s + c.data.length, 0);
    document.getElementById('eis-parseError').style.display = 'none';
    const fi = document.getElementById('eis-fileInfoRow');
    if (fi) {
        fi.style.display = 'flex';
        document.getElementById('eis-fileName').textContent = filename;
        document.getElementById('eis-fileMeta').textContent = `${eisImportedConditions.length} conditions · ${totalPts} points`;
    }
    // Show condition section
    const cs = document.getElementById('eis-conditionSection');
    if (cs) cs.style.display = '';
    renderConditionPills();
}

function renderConditionPills() {
    const bar = document.getElementById('eis-conditionBar');
    if (!bar) return;
    bar.innerHTML = eisImportedConditions.map((c, i) => `
      <div class="eis-cond-pill ${c.active ? 'active' : ''}" data-idx="${i}"
           style="border-color:${c.active ? c.color.line : 'var(--eis-border)'}; color:${c.active ? c.color.line : 'var(--eis-muted)'}">
        <span style="width:8px;height:8px;border-radius:50%;background:${c.color.line};display:inline-block"></span>
        ${c.name} <span style="font-size:9px;opacity:0.6">(${c.data.length}pts)</span>
      </div>`).join('');
    // Wire clicks
    bar.querySelectorAll('.eis-cond-pill').forEach(p => p.onclick = () => {
        const idx = parseInt(p.dataset.idx);
        eisImportedConditions[idx].active = !eisImportedConditions[idx].active;
        renderConditionPills();
        // If results visible, refresh charts
        if (document.getElementById('eis-resultsSection')?.style.display !== 'none') {
            renderMultiNyquist(eisImportedConditions);
        }
    });
}

function applyImportedData() {
    if (!eisImportedConditions.length) return;
    // Show results section
    const ph = document.getElementById('eis-placeholder'); if (ph) ph.style.display = 'none';
    const rs = document.getElementById('eis-resultsSection'); if (rs) rs.style.display = 'flex';
    document.getElementById('eis-circuitTag').textContent = 'IMPORTED DATA';

    // Render multi-condition charts
    renderMultiNyquist(eisImportedConditions);

    // Compute metrics for first active condition
    const firstActive = eisImportedConditions.find(c => c.active);
    if (firstActive) {
        const sorted = [...firstActive.data].sort((a, b) => b.f - a.f);
        const highF = sorted[0], lowF = sorted[sorted.length - 1];
        const Rs = highF.Zre;
        const Rct = Math.max(1, lowF.Zre - highF.Zre);
        const fchar = sorted.reduce((best, d) => d.Zim > best.Zim ? d : best, sorted[0]);
        const Cdl = fchar.f > 0 ? 1 / (2 * Math.PI * fchar.f * Rct) : 20e-6;
        const params = { Rs, Rct, Cdl, W: Rct * 0.1, alpha: 0.85, circuit: eisSelectedCircuit, fmin: lowF.f, fmax: highF.f };
        const metrics = computeMetrics(params);
        renderKPIs(metrics);
        renderCircuitDiagram(eisSelectedCircuit);
        renderParamsTable(params, metrics);
        renderElectrochemTable(metrics, params);

        // AI summary with per-condition comparison
        const aiEl = document.getElementById('eis-aiResponse');
        if (aiEl) {
            let initialSummary = `<strong class="eis-ai-title">Imported Data — ${eisImportedConditions.length} Conditions Detected:</strong><br><br>` +
                eisImportedConditions.map(c => {
                    const s = [...c.data].sort((a, b) => b.f - a.f);
                    const cRs = s[0].Zre.toFixed(1);
                    const cRct = (Math.max(1, s[s.length - 1].Zre - s[0].Zre) / 1000).toFixed(3);
                    const maxZim = Math.max(...c.data.map(d => d.Zim)).toFixed(1);
                    return `<span style="color:${c.color.line};font-weight:600">${c.name}</span>: ` +
                        `Rs=<span class="eis-ai-hl">${cRs} Ω</span>, ` +
                        `Rct=<span class="eis-ai-hl">${cRct} kΩ</span>, ` +
                        `max(-Z'')=<span class="eis-ai-hl">${maxZim} Ω</span>`;
                }).join('<br>') +
                `<br><br><strong class="eis-ai-title">Comparison:</strong><br>` +
                (eisImportedConditions.length >= 2 ? (() => {
                    const c1 = eisImportedConditions[0], c2 = eisImportedConditions[1];
                    const r1 = Math.max(1, c1.data[c1.data.length - 1].Zre - c1.data[0].Zre);
                    const r2 = Math.max(1, c2.data[c2.data.length - 1].Zre - c2.data[0].Zre);
                    const lower = r1 < r2 ? c1.name : c2.name;
                    return `<span class="eis-ai-hl">${lower}</span> shows lower charge transfer resistance, indicating better electrochemical activity.`;
                })() : 'Single condition loaded — add more conditions for comparison.');

            initialSummary += `<br><br><span style="font-size:11px;color:var(--eis-muted);">Running ML Model 1 on <strong>${firstActive.name}</strong>...</span>`;
            aiEl.innerHTML = initialSummary;

            (async () => {
                try {
                    const payload = {
                        spectrum_id: firstActive.name,
                        points: sorted.map(d => ({ freq: d.f, Zre: d.Zre, Zim: -d.Zim })),
                        run_kk_first: true
                    };

                    const anomalyRes = await fetch('http://localhost:8001/api/anomaly/detect', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    });

                    if (!anomalyRes.ok) throw new Error("API not strictly reachable");
                    const resData = await anomalyRes.json();

                    let m1Html = `<br><br><strong class="eis-ai-title">M1 · Anomaly Detection (${firstActive.name}):</strong><br>`;

                    if (resData.kk_valid === true) {
                        m1Html += `<span class="eis-kpi-badge" style="background:rgba(0,255,157,0.15);color:#00ff9d;border:1px solid #00ff9d;padding:2px 6px;">KK PASS</span> Residual: ${(resData.kk_residual * 100).toFixed(2)}%<br>`;
                    } else if (resData.kk_valid === false) {
                        m1Html += `<span class="eis-kpi-badge" style="background:rgba(255,107,53,0.15);color:#ff6b35;border:1px solid #ff6b35;padding:2px 6px;">KK FAIL</span> Residual: ${(resData.kk_residual * 100).toFixed(2)}%<br>`;
                    }

                    if (resData.is_anomaly) {
                        m1Html += `<br><span class="eis-kpi-badge" style="background:rgba(255,107,53,0.15);color:#ff6b35;border:1px solid #ff6b35;padding:2px 6px;">ANOMALY</span> Score: ${resData.score.toFixed(3)} (Threshold: ${resData.threshold.toFixed(2)})<br>`;
                        m1Html += `<span style="font-size:11px;color:#ff6b35;">${resData.message}</span>`;
                    } else {
                        m1Html += `<br><span class="eis-kpi-badge" style="background:rgba(0,255,157,0.15);color:#00ff9d;border:1px solid #00ff9d;padding:2px 6px;">HEALTHY</span> Score: ${resData.score.toFixed(3)}<br>`;
                        m1Html += `<span style="font-size:11px;color:var(--eis-muted);">${resData.message}</span>`;
                    }

                    aiEl.innerHTML = initialSummary.replace(`<br><br><span style="font-size:11px;color:var(--eis-muted);">Running ML Model 1 on <strong>${firstActive.name}</strong>...</span>`, '') + m1Html;

                } catch (e) {
                    console.warn("M1 Backend unavailable:", e);
                    aiEl.innerHTML = initialSummary.replace(`Running ML Model 1 on <strong>${firstActive.name}</strong>...`, '<span style="color:#ff6b35">M1 Backend offline. Run <code>python ml_pipeline/app.py</code></span>');
                }
            })();
        }
    }
}

// ══════════════════ RUN ANALYSIS ══════════════════
function runEISAnalysis() {
    const inputs = {
        potential: parseFloat(document.getElementById('eis-potential')?.value || 0.2),
        current: parseFloat(document.getElementById('eis-current')?.value || 5.2),
        fmin: parseFloat(document.getElementById('eis-fmin')?.value || 0.01),
        fmax: parseFloat(document.getElementById('eis-fmax')?.value || 100000),
        material: document.getElementById('eis-material')?.value || 'pt',
        electrolyte: document.getElementById('eis-electrolyte')?.value || 'kcl',
        concentration: parseFloat(document.getElementById('eis-concentration')?.value || 0.1),
        temperature: parseFloat(document.getElementById('eis-temperature')?.value || 25),
        circuit: eisSelectedCircuit,
    };
    const params = deriveParams(inputs);
    const data = computeEIS(params);
    const metrics = computeMetrics(params);

    // Show results
    const ph = document.getElementById('eis-placeholder'); if (ph) ph.style.display = 'none';
    const rs = document.getElementById('eis-resultsSection'); if (rs) rs.style.display = 'flex';
    document.getElementById('eis-circuitTag').textContent = eisSelectedCircuit.toUpperCase();

    renderKPIs(metrics);
    renderCircuitDiagram(params.circuit);
    renderParamsTable(params, metrics);
    renderElectrochemTable(metrics, params);
    renderEISCharts(data);

    // AI Interpretation + Model 1 (Autoencoder)
    const aiEl = document.getElementById('eis-aiResponse');
    if (aiEl) {
        // Initial Local Summary based on derived parameters
        const isSemicircle = ['randles', 'randles_warburg', 'coating', 'two_rc'].includes(params.circuit);
        let summary = `<strong class="eis-ai-title">Local Assessment:</strong><br>`;
        summary += `The <strong>${params.circuit}</strong> model is ${isSemicircle ? 'suitable for semicircle shapes' : 'suitable for this Nyquist profile'}.<br>`;
        summary += `Rs = <span class="eis-ai-hl">${metrics.Rs} Ω</span> indicates ${metrics.Rs > 50 ? 'high' : 'moderate'} solution resistance. `;
        summary += `Rct = <span class="eis-ai-hl">${metrics.Rct} kΩ</span> suggests ${metrics.Rct < 0.1 ? 'facile kinetics' : 'sluggish kinetics'}.<br>`;
        summary += `<br><span style="font-size:11px;color:var(--eis-muted);">Running ML Model 1 (Anomaly Detection & KK Test)...</span>`;
        aiEl.innerHTML = summary;

        // Async Data API call to FastAPI backend
        (async () => {
            try {
                const payload = {
                    spectrum_id: `simulated_${params.circuit}`,
                    points: data.map(d => ({ freq: d.f, Zre: d.Zre, Zim: -d.Zim })), // Note: Backend Zim expects raw imaginary component (typically negative for capacitive), so if d.Zim is already positive (-Z''), we send -d.Zim
                    run_kk_first: true
                };

                const anomalyRes = await fetch('http://localhost:8001/api/anomaly/detect', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });

                if (!anomalyRes.ok) throw new Error("API not strictly reachable");
                const resData = await anomalyRes.json();

                // Construct M1 response block
                let m1Html = `<br><br><strong class="eis-ai-title">M1 · Anomaly Detection:</strong><br>`;

                // KK Test Result
                if (resData.kk_valid === true) {
                    m1Html += `<span class="eis-kpi-badge" style="background:rgba(0,255,157,0.15);color:#00ff9d;border:1px solid #00ff9d;padding:2px 6px;">KK PASS</span> Residual: ${(resData.kk_residual * 100).toFixed(2)}%<br>`;
                } else if (resData.kk_valid === false) {
                    m1Html += `<span class="eis-kpi-badge" style="background:rgba(255,107,53,0.15);color:#ff6b35;border:1px solid #ff6b35;padding:2px 6px;">KK FAIL</span> Residual: ${(resData.kk_residual * 100).toFixed(2)}%<br>`;
                }

                // Anomaly Result
                if (resData.is_anomaly) {
                    m1Html += `<br><span class="eis-kpi-badge" style="background:rgba(255,107,53,0.15);color:#ff6b35;border:1px solid #ff6b35;padding:2px 6px;">ANOMALY</span> Score: ${resData.score.toFixed(3)} (Threshold: ${resData.threshold.toFixed(2)})<br>`;
                    m1Html += `<span style="font-size:11px;color:#ff6b35;">${resData.message}</span>`;
                } else {
                    m1Html += `<br><span class="eis-kpi-badge" style="background:rgba(0,255,157,0.15);color:#00ff9d;border:1px solid #00ff9d;padding:2px 6px;">HEALTHY</span> Score: ${resData.score.toFixed(3)}<br>`;
                    m1Html += `<span style="font-size:11px;color:var(--eis-muted);">${resData.message}</span>`;
                }

                aiEl.innerHTML = summary.replace('<br><span style="font-size:11px;color:var(--eis-muted);">Running ML Model 1 (Anomaly Detection & KK Test)...</span>', '') + m1Html;

            } catch (e) {
                console.warn("M1 Backend unavailable:", e);
                aiEl.innerHTML = summary.replace('Running ML Model 1', '<span style="color:#ff6b35">M1 Backend offline. Run <code>python ml_pipeline/app.py</code></span>');
            }
        })();
    }
}
// ══════════════════ MAIN RENDER ══════════════════
export function renderEISLab(container) {
    container.innerHTML = buildEISLabHTML();
    // Wire events
    document.querySelectorAll('.eis-circuit-card').forEach(c => c.onclick = () => {
        document.querySelectorAll('.eis-circuit-card').forEach(x => x.classList.remove('active'));
        c.classList.add('active'); eisSelectedCircuit = c.dataset.circuit;
    });
    document.querySelectorAll('.eis-shape-btn').forEach(b => b.onclick = () => {
        document.querySelectorAll('.eis-shape-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active'); eisSelectedShape = b.dataset.shape;
    });
    document.getElementById('eis-reference')?.addEventListener('change', function () {
        const br = document.getElementById('eis-biasRow'); if (br) br.style.display = this.value === 'bias' ? '' : 'none';
    });
    const ampEl = document.getElementById('eis-amplitude');
    if (ampEl) ampEl.oninput = () => { document.getElementById('eis-ampVal').textContent = ampEl.value + ' mV'; };
    document.getElementById('eis-runBtn')?.addEventListener('click', runEISAnalysis);
    document.getElementById('eis-resetBtn')?.addEventListener('click', () => {
        destroyEISCharts(); const ph = document.getElementById('eis-placeholder'); if (ph) ph.style.display = '';
        const rs = document.getElementById('eis-resultsSection'); if (rs) rs.style.display = 'none';
    });
    // File upload
    const uz = document.getElementById('eis-uploadZone');
    const fi = document.getElementById('eis-fileInput');
    if (fi) fi.onchange = () => { if (fi.files[0]) handleEISFileUpload(fi.files[0]); };
    if (uz) {
        uz.ondragover = e => { e.preventDefault(); uz.classList.add('drag-over'); };
        uz.ondragleave = () => uz.classList.remove('drag-over');
        uz.ondrop = e => { e.preventDefault(); uz.classList.remove('drag-over'); if (e.dataTransfer.files[0]) handleEISFileUpload(e.dataTransfer.files[0]); };
    }
    // Apply imported data button
    document.getElementById('eis-applyImportBtn')?.addEventListener('click', applyImportedData);
    // Plot tab switching
    document.querySelectorAll('.eis-plot-tab').forEach(t => t.onclick = () => {
        document.querySelectorAll('.eis-plot-tab').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        const ny = document.getElementById('eis-nyquistTab'), bo = document.getElementById('eis-bodeTab');
        if (t.dataset.tab === 'nyquist') { if (ny) ny.style.display = ''; if (bo) bo.style.display = 'none'; }
        else { if (ny) ny.style.display = 'none'; if (bo) bo.style.display = ''; }
    });
}

export function destroyEISLab() { destroyEISCharts(); eisImportedConditions = []; }

// ══════════════════ HTML TEMPLATE ══════════════════
function buildEISLabHTML() {
    return `
<div class="eis-lab">
  <div class="eis-grid">
    <!-- LEFT PANEL -->
    <div class="eis-left">
      <div class="eis-panel">
        <div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot"></span>ELECTRODE PARAMETERS</div></div>
        <div class="eis-panel-body">
          <div class="eis-section-label">Electrical Input</div>
          <div class="eis-form-grid-2">
            <div class="eis-form-row"><label>Potential (V)</label><input type="number" id="eis-potential" value="0.2" step="0.01"></div>
            <div class="eis-form-row"><label>Current (mA)</label><input type="number" id="eis-current" value="5.2" step="0.1"></div>
          </div>
          <div class="eis-section-label">Frequency Range</div>
          <div class="eis-form-grid-2">
            <div class="eis-form-row"><label>F<sub>min</sub> (Hz)</label><input type="number" id="eis-fmin" value="0.01" step="0.001"></div>
            <div class="eis-form-row"><label>F<sub>max</sub> (Hz)</label><input type="number" id="eis-fmax" value="100000" step="1000"></div>
          </div>
          <div class="eis-range-row"><label>Perturbation Amplitude <span id="eis-ampVal">10 mV</span></label><input type="range" id="eis-amplitude" min="1" max="50" value="10"></div>
          <div class="eis-section-label">Electrode</div>
          <div class="eis-form-row"><label>Reference</label><select id="eis-reference"><option value="ocp">OCP</option><option value="bias">Bias Potential</option><option value="she">SHE</option><option value="sce">SCE</option><option value="ag_agcl">Ag/AgCl</option></select></div>
          <div class="eis-form-row" id="eis-biasRow" style="display:none"><label>Bias vs OCP (V)</label><input type="number" id="eis-biasVoltage" value="0.05" step="0.01"></div>
          <div class="eis-form-row"><label>Material</label><select id="eis-material"><option value="pt">Platinum</option><option value="au">Gold</option><option value="glassy_carbon">Glassy Carbon</option><option value="ito">ITO</option><option value="stainless">Stainless Steel</option><option value="carbon_paste">Carbon Paste</option></select></div>
          <div class="eis-form-row"><label>Area (cm²)</label><input type="number" id="eis-area" value="0.196" step="0.001"></div>
          <div class="eis-section-label">Electrolyte</div>
          <div class="eis-form-row"><label>Type</label><select id="eis-electrolyte"><option value="kcl">KCl</option><option value="nacl">NaCl</option><option value="h2so4">H₂SO₄</option><option value="naoh">NaOH</option><option value="phosphate">PBS</option><option value="fe_redox">Fe²⁺/Fe³⁺</option></select></div>
          <div class="eis-form-grid-2">
            <div class="eis-form-row"><label>Concentration (M)</label><input type="number" id="eis-concentration" value="0.1" step="0.01"></div>
            <div class="eis-form-row"><label>Temperature (°C)</label><input type="number" id="eis-temperature" value="25" step="1"></div>
          </div>
        </div>
      </div>
      <div class="eis-panel">
        <div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot" style="background:#0088ff;box-shadow:0 0 8px #0088ff"></span>IMPORT EXCEL</div></div>
        <div class="eis-panel-body">
          <div class="eis-upload-zone" id="eis-uploadZone"><input type="file" id="eis-fileInput" accept=".xlsx,.xls"><div style="font-size:24px">📂</div><div style="font-family:var(--eis-mono);font-size:11px;color:var(--eis-accent)">DROP EXCEL FILE</div><div style="font-size:10px;color:var(--eis-muted)">or click · .xlsx/.xls</div></div>
          <div id="eis-parseError" style="display:none;margin-top:8px;padding:8px;background:rgba(255,107,53,0.08);border:1px solid rgba(255,107,53,0.3);border-radius:6px;font-size:11px;color:#ff6b35;font-family:var(--eis-mono)"></div>
          <div id="eis-fileInfoRow" style="display:none;margin-top:8px;padding:8px 12px;background:rgba(0,212,170,0.07);border:1px solid rgba(0,212,170,0.2);border-radius:8px"><span id="eis-fileName" style="font-family:var(--eis-mono);font-size:11px;color:var(--eis-accent)"></span> <span id="eis-fileMeta" style="font-size:10px;color:var(--eis-muted);margin-left:8px"></span></div>
          <div id="eis-conditionSection" style="display:none;margin-top:10px">
            <div class="eis-section-label">Conditions</div>
            <div id="eis-conditionBar" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px"></div>
            <button class="eis-btn eis-btn-primary" id="eis-applyImportBtn" style="width:100%">📊 APPLY TO ANALYSIS</button>
          </div>
        </div>
      </div>
      <div class="eis-panel">
        <div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot" style="background:#c77dff;box-shadow:0 0 8px #c77dff"></span>CIRCUIT MODEL</div></div>
        <div class="eis-panel-body">
          <div class="eis-circuit-grid">
            <div class="eis-circuit-card active" data-circuit="randles"><div class="eis-cname">Randles</div><div class="eis-cdesc">Rs+(Cdl‖Rct)</div></div>
            <div class="eis-circuit-card" data-circuit="randles_warburg"><div class="eis-cname">Randles+W</div><div class="eis-cdesc">Rs+(Cdl‖(Rct+Zw))</div></div>
            <div class="eis-circuit-card" data-circuit="cpe"><div class="eis-cname">CPE</div><div class="eis-cdesc">Rs+(CPE‖Rct)</div></div>
            <div class="eis-circuit-card" data-circuit="coating"><div class="eis-cname">Coating</div><div class="eis-cdesc">Rs+(Cc‖(Rpo+…))</div></div>
            <div class="eis-circuit-card" data-circuit="two_rc"><div class="eis-cname">Two RC</div><div class="eis-cdesc">Rs+RC1+RC2</div></div>
            <div class="eis-circuit-card" data-circuit="transmission"><div class="eis-cname">Trans. Line</div><div class="eis-cdesc">Porous electrode</div></div>
          </div>
          <div class="eis-section-label">Nyquist Shape</div>
          <div class="eis-shape-preview">
            <div class="eis-shape-btn active" data-shape="semicircle"><svg viewBox="0 0 60 40" width="48" height="30"><path d="M5,35 Q30,2 55,35" stroke="#00d4aa" fill="none" stroke-width="2"/></svg><span>Semicircle</span></div>
            <div class="eis-shape-btn" data-shape="depressed"><svg viewBox="0 0 60 40" width="48" height="30"><path d="M5,35 Q30,10 55,35" stroke="#0088ff" fill="none" stroke-width="2"/></svg><span>Depressed</span></div>
            <div class="eis-shape-btn" data-shape="warburg_tail"><svg viewBox="0 0 60 40" width="48" height="30"><path d="M5,35 Q20,5 35,20 L55,5" stroke="#ff6b35" fill="none" stroke-width="2"/></svg><span>+Warburg</span></div>
          </div>
          <div class="eis-form-row"><label>Notes</label><textarea id="eis-notes" placeholder="Surface mods, coating, redox mediator..." style="min-height:50px"></textarea></div>
          <div style="display:flex;gap:8px;margin-top:12px">
            <button class="eis-btn eis-btn-primary" id="eis-runBtn" style="flex:2">▶ ANALYZE EIS</button>
            <button class="eis-btn eis-btn-secondary" id="eis-resetBtn" style="flex:1">RESET</button>
          </div>
        </div>
      </div>
    </div>
    <!-- RIGHT PANEL -->
    <div class="eis-right">
      <div class="eis-panel" id="eis-placeholder">
        <div class="eis-panel-body" style="text-align:center;padding:60px 40px">
          <div style="font-size:48px;margin-bottom:16px">⚡</div>
          <div style="font-family:var(--eis-mono);font-size:14px;color:var(--eis-accent);letter-spacing:2px;margin-bottom:8px">EIS ANALYZER READY</div>
          <div style="font-size:13px;color:var(--eis-muted);max-width:320px;margin:0 auto;line-height:1.6">Configure parameters, select a circuit model, and click <strong style="color:var(--eis-text)">ANALYZE EIS</strong> to generate impedance predictions.</div>
        </div>
      </div>
      <div id="eis-resultsSection" style="display:none;flex-direction:column;gap:16px">
        <!-- KPI -->
        <div class="eis-panel"><div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot"></span>IMPEDANCE PROPERTIES</div><div id="eis-circuitTag" style="font-family:var(--eis-mono);font-size:10px;color:var(--eis-muted)">—</div></div><div class="eis-panel-body"><div class="eis-results-grid" id="eis-kpiCards"></div></div></div>
        <!-- PLOTS -->
        <div class="eis-panel"><div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot"></span>IMPEDANCE PLOTS</div><div style="display:flex;gap:4px"><div class="eis-plot-tab active" data-tab="nyquist">Nyquist</div><div class="eis-plot-tab" data-tab="bode">Bode</div></div></div><div class="eis-panel-body">
          <div id="eis-nyquistTab"><div class="eis-charts-row"><div><div class="eis-chart-wrap"><canvas id="eis-nyquistChart"></canvas></div><div class="eis-chart-axis">Z' (Re) → Ω</div></div><div><div class="eis-chart-wrap"><canvas id="eis-admittanceChart"></canvas></div><div class="eis-chart-axis">Y' (Re) → S</div></div></div></div>
          <div id="eis-bodeTab" style="display:none"><div class="eis-charts-row"><div><div class="eis-chart-wrap"><canvas id="eis-bodeMagChart"></canvas></div><div class="eis-chart-axis">Frequency (Hz)</div></div><div><div class="eis-chart-wrap"><canvas id="eis-bodePhaseChart"></canvas></div><div class="eis-chart-axis">Frequency (Hz)</div></div></div></div>
        </div></div>
        <!-- CIRCUIT + TABLE -->
        <div class="eis-charts-row">
          <div class="eis-panel"><div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot"></span>EQUIVALENT CIRCUIT</div></div><div class="eis-panel-body"><div id="eis-circuitDiagram" style="background:var(--eis-bg);border:1px solid var(--eis-border);border-radius:10px;padding:16px;text-align:center"></div><table class="eis-table" id="eis-circuitParams" style="margin-top:14px"></table></div></div>
          <div class="eis-panel"><div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot"></span>ELECTROCHEMICAL ANALYSIS</div></div><div class="eis-panel-body"><table class="eis-table" id="eis-electrochemTable"></table></div></div>
        </div>
        <!-- AI -->
        <div class="eis-panel"><div class="eis-panel-header"><div class="eis-panel-title"><span class="eis-dot"></span>AI INTERPRETATION</div><div style="font-family:var(--eis-mono);font-size:10px;color:var(--eis-muted)">LOCAL ANALYSIS</div></div><div class="eis-panel-body"><div id="eis-aiResponse" class="eis-ai-response" style="font-size:12px;line-height:1.7;color:var(--eis-text)"><em style="color:var(--eis-muted)">Run analysis to see AI interpretation…</em></div></div></div>
      </div>
    </div>
  </div>
</div>`;
}
