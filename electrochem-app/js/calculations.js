/* ════════════════════════════════════════════════════
   Electrochemical Calculations Engine
   ════════════════════════════════════════════════════ */
import { CIRCUIT_MODELS } from './config.js';

/**
 * Main coordinator function. Given an analysis type, data, and parameters,
 * it returns an array of result blocks to render.
 */
export function calculateProperties(type, seriesData, params) {
    if (!seriesData || seriesData.xs.length === 0) return null;
    const { xs, ys } = seriesData;
    const p = params; // user params object mapping 'mass' -> value

    switch (type) {
        case 'cv': return calcCV(xs, ys, p);
        case 'gcd': return calcGCD(xs, ys, p);
        case 'eis-nyquist': return calcNyquist(xs, ys, seriesData.zs, p);
        case 'eis-bode': return calcBode(xs, ys, seriesData.zs, p);
        case 'lsv': return calcLSV(xs, ys, p);
        case 'ca': return calcCA(xs, ys, p);
        default: return null;
    }
}

// ── 1. Cyclic Voltammetry (CV) ─────────────────────────────────
function calcCV(V, I, p) {
    // Integrate using trapezoidal rule: area = 0.5 * sum((V_i+1 - V_i) * (I_i+1 + I_i))
    let area = 0;
    for (let i = 0; i < V.length - 1; i++) {
        area += 0.5 * Math.abs(V[i + 1] - V[i]) * Math.abs(I[i + 1] + I[i]);
    }
    // Formula: Cs = Integral / (2 * scanRate * dV * mass)
    // I is in mA, V is in V. scanRate usually mV/s -> V/s = scanRate/1000
    // mass in mg -> g = mass/1000. => Area in (mA*V). 
    // Cs unit: F/g = (A/g) * s / V. 
    // Let's normalize everything to standard SI temporarily or equivalent.
    // Integral is mA*V.  mass_g = p.mass / 1000. scanRate_V_s = p.scanRate / 1000
    // Cs = Integral(mA*V) / (2 * scanRate_V_s(V/s) * dV(V) * mass_g(g)) * 10^-3 to get A instead of mA
    // Cs = Integral / (2 * scanRate/1000 * dV * mass/1000) * 1e-3 = Integral / (2 * scanRate * dV * mass) * 1000
    const dV = p.vWindow || 1.0;
    const v_Vs = (p.scanRate || 10) / 1000;
    const m_g = (p.mass || 1.0) / 1000;

    const Cs = (area * 1e-3) / (2 * v_Vs * dV * m_g);

    // Peak analysis
    const maxI = Math.max(...I);
    const minI = Math.min(...I);
    const Epa = V[I.indexOf(maxI)];
    const Epc = V[I.indexOf(minI)];
    const dEp = Math.abs(Epa - Epc);

    return [
        {
            title: 'Specific Capacitance', results: [
                { label: 'Cs', value: Cs.toFixed(1), unit: 'F/g', desc: 'Specific Capacitance', formula: 'C_s = ∫|I|dV / (2·V·ΔV·m)', color: 'blue', _raw: Cs },
                { label: 'Integral Area', value: area.toFixed(4), unit: 'mA·V', desc: 'Cyclic Voltammetry Loop Area', formula: '∫|I|dV', color: 'blue', _raw: area }
            ]
        },
        {
            title: 'Peak Analysis', results: [
                { label: 'E_pa', value: Epa.toFixed(3), unit: 'V', desc: 'Anodic Peak Potential', formula: 'V at max(I)', color: 'orange', _raw: Epa },
                { label: 'I_pa', value: maxI.toFixed(2), unit: 'mA', desc: 'Anodic Peak Current', formula: 'max(I)', color: 'pink', _raw: maxI },
                { label: 'E_pc', value: Epc.toFixed(3), unit: 'V', desc: 'Cathodic Peak Potential', formula: 'V at min(I)', color: 'green', _raw: Epc },
                { label: 'I_pc', value: minI.toFixed(2), unit: 'mA', desc: 'Cathodic Peak Current', formula: 'min(I)', color: 'cyan', _raw: minI },
                { label: 'ΔEp', value: (dEp * 1000).toFixed(1), unit: 'mV', desc: 'Peak Potential Separation', formula: '|E_pa - E_pc|', color: 'purple', _raw: dEp * 1000 }
            ]
        }
    ];
}

// ── 2. Galvanostatic Charge/Discharge (GCD) ────────────────────
function calcGCD(t, V, p) {
    // Find peak potential to separate charge and discharge
    const maxV = Math.max(...V);
    const maxIdx = V.indexOf(maxV);

    const t_charge = t[maxIdx] - t[0];
    const t_discharge = t[t.length - 1] - t[maxIdx];
    const I_A = (p.appliedCurrent || 1.0) / 1000; // mA to A
    const m_g = (p.mass || 1.0) / 1000; // mg to g
    const dV = p.vWindow || maxV - Math.min(...V) || 1.0;

    // Cs = I * t_d / (dV * m)
    const Cs = (I_A * t_discharge) / (dV * m_g);

    // E = 0.5 * Cs * dV^2 / 3.6  [Wh/kg]
    const E = (0.5 * Cs * dV * dV) / 3.6;

    // P = E / (t_d / 3600) [W/kg]
    const P = E / (t_discharge / 3600);

    // Coulombic Efficiency = t_d / t_c
    const CE = t_charge > 0 ? (t_discharge / t_charge) * 100 : 0;

    return [
        {
            title: 'Capacitance & Efficiency', results: [
                { label: 'Cs', value: Cs.toFixed(1), unit: 'F/g', desc: 'Specific Capacitance', formula: 'C_s = I·Δt / (ΔV·m)', color: 'blue', _raw: Cs },
                { label: 'η', value: CE.toFixed(1), unit: '%', desc: 'Coulombic Efficiency', formula: 't_discharge / t_charge', color: 'green', _raw: CE }
            ]
        },
        {
            title: 'Energy & Power Density', results: [
                { label: 'E', value: E.toFixed(2), unit: 'Wh/kg', desc: 'Energy Density', formula: 'E = ½·Cs·ΔV² / 3.6', color: 'orange', _raw: E },
                { label: 'P', value: P.toFixed(0), unit: 'W/kg', desc: 'Power Density', formula: 'P = E / t_h', color: 'purple', _raw: P }
            ]
        }
    ];
}

// ── 3. EIS Nyquist ─────────────────────────────────────────────
function calcNyquist(Zreal, Zimag, freq, p) {
    // Rs = X intercept at high freq (min Zreal)
    const Rs = Math.min(...Zreal);

    // Rct: find max -Zimag (apex), then find local minimum of -Zimag after apex
    const maxZimagVal = Math.max(...Zimag);
    const apexIdx = Zimag.indexOf(maxZimagVal);
    let minIdxAfterApex = apexIdx;
    for (let i = apexIdx; i < Zimag.length; i++) {
        if (Zimag[i] < Zimag[minIdxAfterApex]) minIdxAfterApex = i;
    }

    let Rct = 0;
    if (minIdxAfterApex > apexIdx) {
        Rct = Zreal[minIdxAfterApex] - Rs;
    } else {
        Rct = Math.max(...Zreal) - Rs;
    }

    // Equivalent Circuit: Cdl = 1 / (Rct * 2 * pi * f_max)
    let Cdl = null;
    let CdlValue = '-';
    if (freq && freq.length > apexIdx && freq[apexIdx]) {
        const f_max = freq[apexIdx];
        Cdl = 1 / (Rct * 2 * Math.PI * f_max);
        CdlValue = Cdl.toExponential(2);
    }

    // Conductivity σ = L / (Rs * A)
    const L = p.thickness || 0.01; // cm
    const A = p.area || 1.0; // cm^2
    const sigma = L / (Rs * A); // S/cm

    // Electroactive Ability (Exchange current & Rate constant)
    // eta = |Bias - OCP|
    // j0 = RT / (n F Rct A cosh(n f eta / 2))
    // k0 = j0 / (n F C)
    const R_const = 8.314; // J/(mol K)
    const T = 298.15; // K
    const F = 96485; // C/mol
    const n = p.electronCount || 1;
    const C = p.concentration || 0.001; // mol/cm^3
    const eta = Math.abs((p.biasPotential || 0) - (p.ocp || 0));

    const coshTerm = Math.cosh(0.5 * n * F * eta / (R_const * T));
    const j0 = (R_const * T) / (n * F * Rct * A * coshTerm); // A/cm^2
    const k0 = j0 / (n * F * C); // cm/s

    return [
        {
            title: 'Impedance Parameters', results: [
                { label: 'R_s', value: Rs.toFixed(2), unit: 'Ω', desc: 'Solution Resistance', formula: 'Z\' intercept', color: 'blue', _raw: Rs },
                { label: 'R_ct', value: Rct.toFixed(2), unit: 'Ω', desc: 'Charge Transfer Resistance', formula: 'Diameter of semicircle', color: 'orange', _raw: Rct },
                { label: 'σ', value: sigma.toExponential(2), unit: 'S/cm', desc: 'Ionic Conductivity', formula: 'σ = L / (R_s · A)', color: 'green', _raw: sigma }
            ]
        },
        {
            title: 'Equivalent Circuit', results: [
                { label: 'C_dl', value: CdlValue, unit: 'F', desc: 'Double Layer Capacitance', formula: '1 / (R_ct · 2π · f_max)', color: 'purple', _raw: Cdl || 0 }
            ]
        },
        {
            title: 'Electroactive Ability', results: [
                { label: 'j_0', value: j0.toExponential(2), unit: 'A/cm²', desc: 'Exchange Current Density', formula: 'RT / (n F R_ct A)', color: 'pink', _raw: j0 },
                { label: 'k^0', value: k0.toExponential(2), unit: 'cm/s', desc: 'Standard Rate Constant', formula: 'j_0 / (n F C)', color: 'cyan', _raw: k0 }
            ]
        }
    ];
}

// ── 4. EIS Bode ────────────────────────────────────────────────
function calcBode(freq, Zmag, phase, p) {
    // Find |Z| at 1 Hz by interpolation/nearest neighbor
    let z1Hz = 0;
    let phase1Hz = 0;
    if (freq.length > 0) {
        let bestDist = Infinity;
        let bestIdx = 0;
        for (let i = 0; i < freq.length; i++) {
            const dist = Math.abs(freq[i] - 1.0);
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
            }
        }
        z1Hz = Zmag[bestIdx];
        if (phase && phase.length > 0) phase1Hz = phase[bestIdx];
    }

    const L = p.thickness || 0.01;
    const A = p.area || 1.0;
    const sigma = L / ((z1Hz || 1) * A);

    return [
        {
            title: 'Properties at 1 Hz', results: [
                { label: '|Z|₁₋ₕz', value: z1Hz.toFixed(2), unit: 'Ω', desc: 'Impedance Magnitude at 1Hz', formula: '|Z| where f = 1Hz', color: 'blue', _raw: z1Hz },
                { label: 'Phase', value: phase1Hz.toFixed(1), unit: '°', desc: 'Phase Angle at 1Hz', formula: 'Phase where f = 1Hz', color: 'purple', _raw: phase1Hz },
                { label: 'σ_eff', value: sigma.toExponential(2), unit: 'S/cm', desc: 'Effective Conductivity', formula: 'L / (|Z|₁₋ₕz · A)', color: 'green', _raw: sigma }
            ]
        }
    ];
}

// ── 5. Linear Sweep Voltammetry (LSV) ──────────────────────────
function calcLSV(V, I, p) {
    const maxI = Math.max(...I.map(Math.abs));
    // Limit current approx max |I|
    const J_limit = maxI;
    const I_onset_thresh = J_limit * 0.05; // 5% of max

    // Find onset: first point where |I| > 5% of max
    let onsetE = V[0];
    for (let i = 0; i < V.length; i++) {
        if (Math.abs(I[i]) >= I_onset_thresh) {
            onsetE = V[i];
            break;
        }
    }

    // Find Half-wave E_1/2: first point where |I| > 50% of max
    let halfE = V[0];
    for (let i = 0; i < V.length; i++) {
        if (Math.abs(I[i]) >= J_limit * 0.5) {
            halfE = V[i];
            break;
        }
    }

    return [
        {
            title: 'Electrocatalytic Properties', results: [
                { label: 'E_onset', value: onsetE.toFixed(3), unit: 'V', desc: 'Onset Potential', formula: 'E at |J| = 5% max', color: 'blue', _raw: onsetE },
                { label: 'E_½', value: halfE.toFixed(3), unit: 'V', desc: 'Half-Wave Potential', formula: 'E at |J| = 50% max', color: 'orange', _raw: halfE },
                { label: '|J_max|', value: J_limit.toFixed(2), unit: 'mA', desc: 'Limiting Current Density', formula: 'max(|J|)', color: 'purple', _raw: J_limit }
            ]
        }
    ];
}

// ── 6. Chronoamperometry (CA) ──────────────────────────────────
function calcCA(t, I, p) {
    // Cottrell eq: I = n F A C sqrt(D) / (sqrt(pi) sqrt(t))
    // Plot I vs 1/sqrt(t), slope m = n F A C sqrt(D) / sqrt(pi)
    // D = (m * sqrt(pi) / (n F A C))^2

    // Linear regression of I vs 1/sqrt(t)
    const F = 96485; // Faraday constant
    const n = p.electronCount || 1;
    const A = p.area || 1.0;
    const C = p.concentration || 0.001; // mol/cm^3

    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    let N = 0;

    for (let i = 0; i < t.length; i++) {
        if (t[i] > 0) { // Avoid div by zero
            const x = 1 / Math.sqrt(t[i]);
            const y = I[i] / 1000; // I to Amps
            sumX += x; sumY += y;
            sumXY += x * y; sumX2 += x * x;
            N++;
        }
    }

    let slope = 0;
    if (N > 1) {
        slope = (N * sumXY - sumX * sumY) / (N * sumX2 - sumX * sumX);
    }

    const sqrtD = (Math.abs(slope) * Math.sqrt(Math.PI)) / (n * F * A * C);
    const D = sqrtD * sqrtD;

    return [
        {
            title: 'Cottrell Analysis', results: [
                { label: 'D', value: D.toExponential(2), unit: 'cm²/s', desc: 'Diffusion Coefficient', formula: 'slope²·π / (nFAC)²', color: 'blue', _raw: D },
                { label: 'Slope', value: slope.toExponential(2), unit: 'A·s^½', desc: 'I vs t⁻½ slope', formula: 'Linear fit slope', color: 'orange', _raw: slope }
            ]
        }
    ];
}

// ── 7. Equivalent Circuit Fitting & Simulation ─────────────────
/**
 * Given experimental Nyquist data and a model key, extract parameters
 * from the data heuristically, simulate the model's impedance, and
 * return the overlay data + goodness-of-fit.
 */
export function fitCircuitToData(modelKey, Zreal, Zimag, freq) {
    const model = CIRCUIT_MODELS[modelKey];
    if (!model) return null;

    // ── Extract base parameters from experimental data ──
    const Rs = Math.min(...Zreal);

    const maxZimagVal = Math.max(...Zimag);
    const apexIdx = Zimag.indexOf(maxZimagVal);
    let minIdxAfterApex = apexIdx;
    for (let i = apexIdx; i < Zimag.length; i++) {
        if (Zimag[i] < Zimag[minIdxAfterApex]) minIdxAfterApex = i;
    }
    const Rct = (minIdxAfterApex > apexIdx)
        ? Zreal[minIdxAfterApex] - Rs
        : Math.max(...Zreal) - Rs;

    // Cdl from apex frequency
    let Cdl = 1e-5; // fallback
    if (freq && freq.length > apexIdx && freq[apexIdx] > 0) {
        Cdl = 1 / (Rct * 2 * Math.PI * freq[apexIdx]);
    }

    // ── Build parameter object depending on model ──
    const p = { Rs, Rct, Cdl };

    if (modelKey === 'randles-warburg') {
        // Estimate Warburg coefficient from low-freq tail slope
        // At low freqs (after semicircle), Z'' ≈ Aw/sqrt(w)
        // Use last few data points to estimate Aw
        const tailStart = Math.max(minIdxAfterApex, Math.floor(Zreal.length * 0.7));
        let Aw = 10; // fallback
        if (freq && tailStart < Zreal.length - 1) {
            const tailFreqs = freq.slice(tailStart);
            const tailZimag = Zimag.slice(tailStart);
            if (tailFreqs.length > 0 && tailFreqs[0] > 0) {
                Aw = tailZimag[0] * Math.sqrt(2 * Math.PI * tailFreqs[0]);
                if (Aw <= 0 || !isFinite(Aw)) Aw = 10;
            }
        }
        p.Aw = Aw;
    }

    if (modelKey === 'r-rc-rc') {
        // Split the semicircle into two halves heuristically
        p.R1 = Rct * 0.6;
        p.C1 = Cdl;
        p.R2 = Rct * 0.4;
        p.C2 = Cdl * 0.1;
    }

    if (modelKey === 'simple-rc') {
        p.C = Cdl;
    }

    if (modelKey === 'cpe-randles') {
        // CPE approximation: Q ≈ Cdl, alpha ≈ 0.85 (depressed semicircle)
        p.Q = Cdl;
        p.alpha = 0.85;
    }

    // ── Generate frequency range for simulation ──
    let simFreqs;
    if (freq && freq.length > 1) {
        // Use a log-spaced range covering the experimental range
        const fMin = Math.max(Math.min(...freq), 1e-4);
        const fMax = Math.max(...freq);
        const N = 200;
        simFreqs = [];
        for (let i = 0; i < N; i++) {
            simFreqs.push(fMin * Math.pow(fMax / fMin, i / (N - 1)));
        }
    } else {
        // Default: 0.001 Hz to 100 kHz
        simFreqs = [];
        for (let i = 0; i < 200; i++) {
            simFreqs.push(0.001 * Math.pow(1e8, i / 199));
        }
    }

    // ── Simulate ──
    const sim = model.simulate(p, simFreqs);

    // ── Goodness-of-fit (RMSE against experimental) ──
    let sumSq = 0, count = 0;
    if (freq && freq.length > 1) {
        for (let i = 0; i < Zreal.length; i++) {
            // Find nearest simulated frequency
            const f_exp = freq[i];
            let bestIdx = 0, bestDist = Infinity;
            for (let j = 0; j < simFreqs.length; j++) {
                const d = Math.abs(Math.log10(simFreqs[j]) - Math.log10(f_exp));
                if (d < bestDist) { bestDist = d; bestIdx = j; }
            }
            const dr = Zreal[i] - sim.zReal[bestIdx];
            const di = Zimag[i] - sim.zImag[bestIdx];
            sumSq += dr * dr + di * di;
            count++;
        }
    }
    const rmse = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const chi2 = count > 0 ? sumSq / count : 0;

    return {
        modelKey,
        modelTitle: model.title,
        modelDesc: model.desc,
        diagram: model.diagram,
        params: p,
        paramKeys: model.paramKeys,
        simZreal: sim.zReal,
        simZimag: sim.zImag,
        rmse,
        chi2
    };
}

