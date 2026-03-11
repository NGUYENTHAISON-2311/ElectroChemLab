/* ════════════════════════════════════════════════════
   Analysis Types & Sample Data Configuration
   ════════════════════════════════════════════════════ */
export const TYPE_CONFIG = {
    cv: {
        title: 'Cyclic Voltammetry (CV)',
        subtitle: 'Current vs. Potential — Specific Capacitance & Peak Analysis',
        xLabel: 'Potential (V)',
        yLabel: 'Current (mA)',
        hint: '<strong>CV:</strong> Column 1 = Potential (V), Column 2 = Current (mA)',
        params: ['mass', 'scanRate', 'vWindow'],
        sample: [
            [-0.8, -0.05], [-0.6, -0.03], [-0.4, -0.02], [-0.2, -0.01],
            [0, 0.01], [0.2, 0.05], [0.4, 0.18], [0.6, 0.42],
            [0.8, 0.65], [1.0, 0.52], [1.2, 0.3], [1.4, 0.15],
            [1.2, 0.08], [1.0, 0.02], [0.8, -0.04], [0.6, -0.14],
            [0.4, -0.28], [0.2, -0.15], [0.0, -0.06], [-0.2, -0.03],
            [-0.4, -0.02], [-0.6, -0.01], [-0.8, -0.05],
        ],
    },
    lsv: {
        title: 'Linear Sweep Voltammetry (LSV)',
        subtitle: 'Current vs. Potential — Onset Potential & Limiting Current',
        xLabel: 'Potential (V)',
        yLabel: 'Current Density (mA cm⁻²)',
        hint: '<strong>LSV:</strong> Column 1 = Potential (V), Column 2 = Current/Current Density',
        params: ['area'],
        sample: [
            [0.0, -0.01], [0.1, -0.02], [0.2, -0.03], [0.3, -0.05],
            [0.35, -0.12], [0.4, -0.45], [0.45, -1.20], [0.5, -2.80],
            [0.55, -4.50], [0.60, -5.20], [0.65, -5.60], [0.70, -5.80],
            [0.75, -5.90], [0.80, -5.95],
        ],
    },
    'eis-nyquist': {
        title: 'EIS — Nyquist Plot',
        subtitle: "-Z'' (Ω) vs. Z' (Ω) — Resistance & Conductivity",
        xLabel: "Z' (Ω)",
        yLabel: "-Z'' (Ω)",
        hint: "<strong>Nyquist:</strong> Column 1 = Z' (Ω), Column 2 = −Z'' (Ω), Column 3 = Freq (Hz) [opt]",
        params: ['area', 'thickness', 'biasPotential', 'ocp', 'refPotential', 'concentration', 'electronCount'],
        sample: [
            [5.1, 0.4, 100000], [5.8, 1.2, 50000], [7.0, 3.0, 10000], [9.5, 6.5, 5000], [13, 10.5, 1000],
            [18, 14.2, 500], [24, 16.8, 100], [30, 17.5, 50], [38, 16.0, 10], [46, 13.2, 5],
            [55, 10.0, 1], [64, 7.2, 0.5], [72, 5.2, 0.1], [80, 3.8, 0.05], [88, 2.7, 0.01],
            [95, 2.0, 0.005], [100, 1.6, 0.001],
        ],
    },
    'eis-bode': {
        title: 'EIS — Bode Plot',
        subtitle: '|Z| (Ω) & Phase (°) vs. Frequency (Hz)',
        xLabel: 'Frequency (Hz)',
        yLabel: '|Z| (Ω)',
        hint: '<strong>Bode:</strong> Col 1 = Frequency, Col 2 = |Z|, Col 3 = Phase [optional]',
        params: ['area', 'thickness'],
        sample: [
            [0.01, 210, -72], [0.05, 185, -68], [0.1, 160, -63], [0.5, 120, -55],
            [1, 90, -48], [5, 60, -38], [10, 42, -30], [50, 24, -18],
            [100, 18, -12], [500, 12, -6], [1000, 10, -3], [5000, 8, -1],
            [10000, 7, -0.5],
        ],
    },
    gcd: {
        title: 'Galvanostatic Charge/Discharge (GCD)',
        subtitle: 'Potential vs. Time — Capacitance & Energy Density',
        xLabel: 'Time (s)',
        yLabel: 'Potential (V)',
        hint: '<strong>GCD:</strong> Column 1 = Time (s), Column 2 = Potential (V)',
        params: ['mass', 'appliedCurrent', 'vWindow'],
        sample: [
            [0, 0.00], [5, 0.08], [10, 0.16], [18, 0.25], [28, 0.35],
            [40, 0.46], [55, 0.58], [72, 0.68], [90, 0.78], [110, 0.88],
            [130, 0.96], [145, 1.00], [148, 0.98], [152, 0.90], [160, 0.80],
            [172, 0.70], [186, 0.60], [202, 0.50], [220, 0.40], [240, 0.30],
            [262, 0.20], [285, 0.10], [300, 0.02],
        ],
    },
    ca: {
        title: 'Chronoamperometry (CA)',
        subtitle: 'Current vs. Time — Cottrell Diffusion Analysis',
        xLabel: 'Time (s)',
        yLabel: 'Current (mA)',
        hint: '<strong>CA:</strong> Column 1 = Time (s), Column 2 = Current (mA)',
        params: ['area', 'electronCount', 'concentration'],
        sample: [
            [0.1, 8.5], [1, 5.2], [2, 3.8], [3, 3.0], [4, 2.6], [5, 2.3], [6, 2.1],
            [8, 1.9], [10, 1.75], [14, 1.64], [18, 1.56], [25, 1.48], [35, 1.43],
            [50, 1.38], [70, 1.34], [100, 1.30], [140, 1.27], [200, 1.25],
        ],
    },
};

// Parameter dictionary for UI rendering
export const PARAMS_DICT = {
    mass: { label: 'Electrode Mass', unit: 'mg', default: 1.0 },
    area: { label: 'Electrode Area', unit: 'cm²', default: 1.0 },
    thickness: { label: 'Thickness', unit: 'cm', default: 0.01 },
    scanRate: { label: 'Scan Rate', unit: 'mV/s', default: 10 },
    vWindow: { label: 'Potential Window (ΔV)', unit: 'V', default: 1.0 },
    appliedCurrent: { label: 'Applied Current', unit: 'mA', default: 1.0 },
    electronCount: { label: 'Electrons (n)', unit: '', default: 1 },
    concentration: { label: 'Concentration', unit: 'mol/cm³', default: 0.001 },
    biasPotential: { label: 'Bias Potential', unit: 'V', default: 0.0 },
    ocp: { label: 'OCP', unit: 'V', default: 0.0 },
    refPotential: { label: 'Ref Potential', unit: 'V', default: 0.21 },
};

// Colors palette for series
export const COLORS = [
    '#3b82f6', '#10b981', '#f59e0b', '#ef4444',
    '#8b5cf6', '#06b6d4', '#f97316', '#ec4899'
];

// ── Equivalent Circuit Model Definitions ────────────────────────
// Each model defines:
//   title, desc, diagram (ASCII art), paramKeys,
//   simulate(params, freqs) → { zReal[], zImag[] }
export const CIRCUIT_MODELS = {
    randles: {
        title: 'Randles',
        desc: 'Rs + (Rct ‖ Cdl)',
        diagram: '─[ Rs ]──┬──[ Rct ]──┬──\n          │           │\n          └───| Cdl |──┘',
        paramKeys: ['Rs', 'Rct', 'Cdl'],
        simulate(p, freqs) {
            const zR = [], zI = [];
            for (const f of freqs) {
                const w = 2 * Math.PI * f;
                // Z_parallel = 1 / (1/Rct + jwCdl)
                // = Rct / (1 + jwRctCdl)
                const denom = 1 + (w * p.Rct * p.Cdl) ** 2;
                const Zp_re = p.Rct / denom;
                const Zp_im = -w * p.Rct * p.Rct * p.Cdl / denom;
                zR.push(p.Rs + Zp_re);
                zI.push(-Zp_im); // we store -Z''
            }
            return { zReal: zR, zImag: zI };
        }
    },
    'randles-warburg': {
        title: 'Randles + Warburg',
        desc: 'Rs + (( Rct + W ) ‖ Cdl)',
        diagram: '─[ Rs ]──┬──[ Rct ]──[ W ]──┬──\n          │                    │\n          └──────| Cdl |───────┘',
        paramKeys: ['Rs', 'Rct', 'Cdl', 'Aw'],
        simulate(p, freqs) {
            const zR = [], zI = [];
            for (const f of freqs) {
                const w = 2 * Math.PI * f;
                const sqrtW = Math.sqrt(w);
                // Warburg: Zw = Aw/sqrt(w) * (1 - j)
                const Zw_re = p.Aw / sqrtW;
                const Zw_im = -p.Aw / sqrtW;
                // Faradaic: Zf = Rct + Zw
                const Zf_re = p.Rct + Zw_re;
                const Zf_im = Zw_im;
                // Capacitor: Yc = jwCdl → Yc_re=0, Yc_im=wCdl
                // Y_total = 1/Zf + Yc
                const Zf_mag2 = Zf_re * Zf_re + Zf_im * Zf_im;
                const Yf_re = Zf_re / Zf_mag2;
                const Yf_im = -Zf_im / Zf_mag2;
                const Yt_re = Yf_re;
                const Yt_im = Yf_im + w * p.Cdl;
                const Yt_mag2 = Yt_re * Yt_re + Yt_im * Yt_im;
                const Zp_re = Yt_re / Yt_mag2;
                const Zp_im = -Yt_im / Yt_mag2;
                zR.push(p.Rs + Zp_re);
                zI.push(-Zp_im);
            }
            return { zReal: zR, zImag: zI };
        }
    },
    'r-rc-rc': {
        title: 'R(RC)(RC)',
        desc: 'Rs + (R1 ‖ C1) + (R2 ‖ C2)',
        diagram: '─[ Rs ]──┬──[ R1 ]──┬──┬──[ R2 ]──┬──\n          │          │  │          │\n          └──| C1 |──┘  └──| C2 |──┘',
        paramKeys: ['Rs', 'R1', 'C1', 'R2', 'C2'],
        simulate(p, freqs) {
            const zR = [], zI = [];
            for (const f of freqs) {
                const w = 2 * Math.PI * f;
                // First RC parallel
                const d1 = 1 + (w * p.R1 * p.C1) ** 2;
                const Z1_re = p.R1 / d1;
                const Z1_im = -w * p.R1 * p.R1 * p.C1 / d1;
                // Second RC parallel
                const d2 = 1 + (w * p.R2 * p.C2) ** 2;
                const Z2_re = p.R2 / d2;
                const Z2_im = -w * p.R2 * p.R2 * p.C2 / d2;
                zR.push(p.Rs + Z1_re + Z2_re);
                zI.push(-(Z1_im + Z2_im));
            }
            return { zReal: zR, zImag: zI };
        }
    },
    'simple-rc': {
        title: 'Simple RC',
        desc: 'Rs + C',
        diagram: '─[ Rs ]──| C |──',
        paramKeys: ['Rs', 'C'],
        simulate(p, freqs) {
            const zR = [], zI = [];
            for (const f of freqs) {
                const w = 2 * Math.PI * f;
                zR.push(p.Rs);
                zI.push(1 / (w * p.C)); // -Z'' = 1/(wC)
            }
            return { zReal: zR, zImag: zI };
        }
    },
    'cpe-randles': {
        title: 'CPE Randles',
        desc: 'Rs + (Rct ‖ CPE)',
        diagram: '─[ Rs ]──┬──[ Rct ]──┬──\n          │           │\n          └──[ CPE ]──┘',
        paramKeys: ['Rs', 'Rct', 'Q', 'alpha'],
        simulate(p, freqs) {
            const zR = [], zI = [];
            for (const f of freqs) {
                const w = 2 * Math.PI * f;
                // CPE admittance: Y_cpe = Q * (jw)^alpha
                const angle = p.alpha * Math.PI / 2;
                const mag = p.Q * Math.pow(w, p.alpha);
                const Yc_re = mag * Math.cos(angle);
                const Yc_im = mag * Math.sin(angle);
                // Y_total = 1/Rct + Y_cpe
                const Yt_re = 1 / p.Rct + Yc_re;
                const Yt_im = Yc_im;
                const Yt_mag2 = Yt_re * Yt_re + Yt_im * Yt_im;
                const Zp_re = Yt_re / Yt_mag2;
                const Zp_im = -Yt_im / Yt_mag2;
                zR.push(p.Rs + Zp_re);
                zI.push(-Zp_im);
            }
            return { zReal: zR, zImag: zI };
        }
    }
};
