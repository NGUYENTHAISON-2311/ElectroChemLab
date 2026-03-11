/* ════════════════════════════════════════════════════
   ML Bridge — connects the electrochem-app to the
   ElectrodeLab ML Pipeline FastAPI server.

   Integration points:
     • Reads current EIS series from the app store
     • Extracts calculation results (Rs, Rct, Cdl)
       computed by calculations.js as PINN calibration hints
     • POSTs to http://localhost:8000/api/pipeline/from_app
     • Renders ML result cards into #ml-results-mount
     • Overlays the PINN-fitted circuit onto the existing Plotly chart

   Usage (called from app.js):
     import { runMLAnalysis, renderMLPanel } from './ml-bridge.js';
   ════════════════════════════════════════════════════ */

const ML_SERVER = 'http://localhost:8001';

// ── Public API ────────────────────────────────────────────────────

/**
 * Run the full ML pipeline on the first visible EIS series.
 * @param {Object} state    - app store state snapshot
 * @param {Object} calcRes  - result of calculateProperties() for this series
 * @param {string} mountId  - DOM id to render results into
 */
export async function runMLAnalysis(state, calcRes, mountId = 'ml-results-mount') {
  const mount = document.getElementById(mountId);
  if (!mount) return;

  const vis = state.series.filter(s => s.visible);
  if (!vis.length) {
    _renderError(mount, 'No visible EIS series to analyse.');
    return;
  }

  _renderLoading(mount);

  const s = vis[0];
  const payload = _buildPayload(s, state, calcRes);

  try {
    const res = await fetch(`${ML_SERVER}/api/pipeline/from_app`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || res.statusText);
    }

    const report = await res.json();
    _renderReport(mount, report, s.color);

  } catch (err) {
    if (err.name === 'TypeError' && err.message.includes('fetch')) {
      _renderError(mount, 'ML server not running. Start it with: python ml_pipeline/app.py');
    } else {
      _renderError(mount, `ML analysis failed: ${err.message}`);
    }
  }
}

/**
 * Run only the fast 3-stage check (KK + anomaly + circuit classify).
 * Returns in <500 ms. Useful for quick data quality checks.
 */
export async function runQuickCheck(state, mountId = 'ml-results-mount') {
  const mount = document.getElementById(mountId);
  if (!mount) return;

  const vis = state.series.filter(s => s.visible);
  if (!vis.length) { _renderError(mount, 'No visible EIS series.'); return; }

  _renderLoading(mount, 'Quick EIS check…');
  const s = vis[0];

  try {
    const res = await fetch(`${ML_SERVER}/api/pipeline/quick_eis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        spectrum_id: s.name || 'series_001',
        xs: s.xs,   // Zreal
        ys: s.ys,   // -Zimag
        zs: s.zs || null,
      }),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || res.statusText);
    const r = await res.json();
    _renderQuickCheck(mount, r, s.color);
  } catch (err) {
    _renderError(mount, err.name === 'TypeError' ?
      'ML server not running.' : `Quick check failed: ${err.message}`);
  }
}

/**
 * Ensure the #ml-results-mount div exists after #results-mount.
 * Buttons are already rendered by app.js — this is idempotent.
 */
export function renderMLPanel(state) {
  const isEIS = state.type === 'eis-nyquist' || state.type === 'eis-bode';
  if (!isEIS) return;

  if (!document.getElementById('ml-results-mount')) {
    const mount = document.createElement('div');
    mount.id = 'ml-results-mount';
    const anchor = document.getElementById('results-mount');
    if (anchor) anchor.insertAdjacentElement('afterend', mount);
    else document.getElementById('chart-cont')?.appendChild(mount);
  }

  _injectStyles();
}

// ── Private helpers ───────────────────────────────────────────────

function _buildPayload(series, state, calcRes) {
  // Extract calculation hints from calcRes (output of calculateProperties())
  let hint_Rs = null, hint_Rct = null, hint_Cdl = null;
  if (calcRes && Array.isArray(calcRes)) {
    calcRes.forEach(block => {
      block.results?.forEach(r => {
        if (r.label === 'R_s') hint_Rs = r._raw;
        if (r.label === 'R_ct') hint_Rct = r._raw;
        if (r.label === 'C_dl') hint_Cdl = r._raw;
      });
    });
  }

  return {
    spectrum_id: series.name || 'series_001',
    xs: series.xs,         // Zreal (Ω)
    ys: series.ys,         // -Zimag (Ω)
    zs: series.zs || null, // freq (Hz) if available
    params: state.params,
    calc_results: { Rs: hint_Rs, Rct: hint_Rct, Cdl: hint_Cdl },
    E: state.params?.biasPotential ?? 0.0,
    c: state.params?.concentration ?? 0.1,
    T: 300.0,
  };
}

function _renderLoading(mount, msg = 'Running ML pipeline…') {
  mount.innerHTML = `
      <div class="ml-loading">
        <div class="ml-spinner"></div>
        <span>${msg}</span>
      </div>`;
}

function _renderError(mount, msg) {
  mount.innerHTML = `
      <div class="ml-error">
        <span style="font-size:16px">⚠️</span>
        <span>${msg}</span>
      </div>`;
}

function _renderReport(mount, report, seriesColor) {
  const d = report.decisions || [];
  const decisionBadges = d.map(dec => {
    const colorMap = {
      REJECT: 'red', HOLD: 'orange', FLAG: 'orange',
      WARN: 'yellow', RECOMMEND: 'blue', POSITIVE: 'green', PROCEED: 'green',
    };
    const c = colorMap[dec.action] || 'gray';
    return `<span class="ml-badge ml-badge-${c}">${dec.action}</span>`;
  }).join('');

  const kk = report.kk || {};
  const an = report.anomaly || {};
  const ci = report.circuit || {};
  const pi = report.pinn || {};

  const kkBadge = kk.valid === false
    ? '<span class="ml-badge ml-badge-red">KK FAIL</span>'
    : '<span class="ml-badge ml-badge-green">KK PASS</span>';

  const anomBadge = an.flag
    ? '<span class="ml-badge ml-badge-red">ANOMALY</span>'
    : an.score != null ? '<span class="ml-badge ml-badge-green">HEALTHY</span>' : '';

  const circuitHtml = ci.name ? `
      <div class="ml-row">
        <span class="ml-key">Circuit</span>
        <span class="ml-val">${ci.name}</span>
        <span class="ml-subval">conf ${(ci.confidence * 100).toFixed(0)}%</span>
        ${ci.uncertain ? '<span class="ml-badge ml-badge-orange">UNCERTAIN</span>' : ''}
      </div>` : '';

  const pinnHtml = pi.Rs != null ? `
      <div class="ml-section-title">PINN Parameters</div>
      ${_paramRow('Rs', pi.Rs, pi.Rs_unc, 'Ω')}
      ${_paramRow('Rct', pi.Rct, pi.Rct_unc, 'Ω')}
      ${_paramRow('Cdl', pi.Cdl, pi.Cdl_unc, 'F', true)}
      ${_paramRow('σ_W', pi.sigma, pi.sigma_unc, 'Ω·s⁻½')}
      <div class="ml-row ml-row-highlight">
        <span class="ml-key">ECSA factor</span>
        <span class="ml-val" style="color:var(--green)">${pi.ECSA_factor?.toFixed(2)}×</span>
      </div>
      <div class="ml-section-title" style="margin-top:10px;">Recommended Conditions</div>
      ${_condRow('E*', pi.optimal_E, 'V')}
      ${_condRow('c*', pi.optimal_c, 'mol/L')}
      ${_condRow('T*', pi.optimal_T, 'K')}
    ` : '';

  const jsHints = report.js_hints || {};
  const hintsHtml = jsHints.Rs != null ? `
      <div class="ml-section-title">App Calc Reference</div>
      <div class="ml-row"><span class="ml-key">Rs (app)</span><span class="ml-val">${jsHints.Rs?.toFixed(2)} Ω</span></div>
      <div class="ml-row"><span class="ml-key">Rct (app)</span><span class="ml-val">${jsHints.Rct?.toFixed(2)} Ω</span></div>
    ` : '';

  mount.innerHTML = `
      <div class="ml-results-panel">
        <div class="ml-header">
          <span style="font-size:16px">🤖</span>
          <span class="ml-title">ML Analysis — <span style="color:${seriesColor}">${report.spectrum_id}</span></span>
          <div style="margin-left:auto; display:flex; gap:6px; flex-wrap:wrap;">
            ${kkBadge} ${anomBadge} ${decisionBadges}
          </div>
        </div>

        <div class="ml-body">
          <!-- Left column: quality + circuit -->
          <div class="ml-col">
            <div class="ml-section-title">Data Quality</div>
            <div class="ml-row">
              <span class="ml-key">KK residual</span>
              <span class="ml-val">${(kk.residual * 100)?.toFixed(2)}%</span>
            </div>
            ${_renderM1Card(an)}
            ${circuitHtml}
            ${hintsHtml}
          </div>

          <!-- Right column: PINN -->
          <div class="ml-col">
            ${pinnHtml}
          </div>
        </div>

        <div class="ml-recommendation">
          <span style="font-size:12px; font-weight:600; color:var(--text-secondary);">Recommendation:</span>
          <pre class="ml-rec-text">${report.recommendation || '—'}</pre>
        </div>
      </div>`;

  if (an.x_recon) _overlayAERecon(an.x_recon);
  _overlayPINNFit(report);
}

function _renderQuickCheck(mount, r, color) {
  const kk = r.kk || {};
  const an = r.anomaly || {};
  const ci = r.circuit || {};
  const decColor = { REJECT: 'red', HOLD: 'orange', PROCEED: 'green' }[r.decision] || 'gray';

  mount.innerHTML = `
      <div class="ml-results-panel">
        <div class="ml-header">
          <span>⚡</span>
          <span class="ml-title">Quick EIS Check — <span style="color:${color}">${r.spectrum_id}</span></span>
          <span class="ml-badge ml-badge-${decColor}" style="margin-left:auto">${r.decision}</span>
        </div>
        <div class="ml-body" style="flex-direction:column; gap:6px;">
          <div class="ml-row">
            <span class="ml-key">KK valid</span>
            <span class="ml-val">${kk.valid ? '✓ yes' : '✗ no'}</span>
            <span class="ml-subval">residual ${(kk.residual * 100)?.toFixed(2)}%</span>
          </div>
          ${an.score != null ? `<div class="ml-row">
            <span class="ml-key">Anomaly</span>
            <span class="ml-val">${an.flag ? '⚠ flagged' : '✓ healthy'}</span>
            <span class="ml-subval">score ${an.score?.toFixed(4)}</span>
          </div>` : ''}
          ${ci.name ? `<div class="ml-row">
            <span class="ml-key">Circuit</span>
            <span class="ml-val">${ci.name}</span>
            <span class="ml-subval">conf ${(ci.confidence * 100)?.toFixed(0)}% ${ci.uncertain ? '⚠ uncertain' : ''}</span>
          </div>` : ''}
          ${r.reason ? `<div class="ml-row" style="margin-top:6px;"><span class="ml-key">Reason</span><span class="ml-val">${r.reason}</span></div>` : ''}
        </div>
      </div>`;
}

function _paramRow(label, val, unc, unit, sci = false) {
  const fmt = v => v == null ? '—' : sci ? v.toExponential(2) : v.toFixed(3);
  return `<div class="ml-row">
      <span class="ml-key">${label}</span>
      <span class="ml-val">${fmt(val)} ${unit}</span>
      <span class="ml-subval">±${fmt(unc)}</span>
    </div>`;
}

function _condRow(label, val, unit) {
  const fmt = v => v == null ? '—' : v.toFixed(3);
  return `<div class="ml-row ml-row-highlight">
      <span class="ml-key">${label}</span>
      <span class="ml-val" style="color:var(--accent-light)">${fmt(val)} ${unit}</span>
    </div>`;
}

/**
 * M1 visual card: score gauge + per-group reconstruction error bars.
 */
function _renderM1Card(an) {
  if (an.score == null) return '';
  const thr   = an.threshold ?? 1.0;
  const pct   = Math.min(100, (an.score / (thr * 1.5)) * 100).toFixed(1);
  const color = an.flag ? '#ef4444' : '#10b981';
  const ge    = an.per_group_errors || {};

  const groupBar = (label, val, max) => {
    const p = max > 0 ? Math.min(100, (val / max) * 100).toFixed(1) : 0;
    return `
      <div style="display:flex;align-items:center;gap:6px;font-size:10px;margin:2px 0;">
        <span style="width:46px;color:var(--text-muted);font-family:monospace">${label}</span>
        <div style="flex:1;height:6px;background:var(--bg-deep);border-radius:3px;overflow:hidden;">
          <div style="width:${p}%;height:100%;background:${color};border-radius:3px;transition:width 0.4s;"></div>
        </div>
        <span style="width:36px;text-align:right;color:var(--text-secondary);font-family:monospace">${val != null ? val.toExponential(1) : '—'}</span>
      </div>`;
  };

  const maxErr = Math.max(ge.spectral ?? 0, ge.stats ?? 0, ge.domain ?? 0, 1e-9);

  return `
    <div class="ml-section-title" style="margin-top:6px;">M1 Anomaly Score</div>
    <div style="padding:2px 0 6px;">
      <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text-muted);margin-bottom:3px;font-family:monospace;">
        <span>score ${an.score?.toFixed(5)}</span>
        <span>thr ${thr.toFixed(5)}</span>
      </div>
      <div style="height:10px;background:var(--bg-deep);border-radius:5px;overflow:hidden;position:relative;">
        <div style="width:${pct}%;height:100%;background:${color};border-radius:5px;transition:width 0.4s;"></div>
        <div style="position:absolute;top:0;left:${(100 / 1.5).toFixed(1)}%;width:2px;height:100%;background:rgba(255,255,255,0.3);"></div>
      </div>
    </div>
    <div class="ml-section-title">Reconstruction Error by Group</div>
    ${groupBar('spectral', ge.spectral, maxErr)}
    ${groupBar('stats', ge.stats, maxErr)}
    ${groupBar('domain', ge.domain, maxErr)}
  `;
}

/**
 * Overlay the AE-reconstructed spectrum on the Nyquist chart (normalised space, shape only).
 */
function _overlayAERecon(x_recon) {
  if (!x_recon || typeof Plotly === 'undefined') return;
  const n = 60;
  const zre = x_recon.slice(0, n);
  const zim = x_recon.slice(n, 2 * n).map(v => -v);
  try {
    Plotly.addTraces('plotly-chart', {
      x: zre, y: zim,
      name: 'AE Reconstruction',
      mode: 'lines', type: 'scatter',
      line: { color: '#8b5cf6', width: 1.5, dash: 'dot' },
      opacity: 0.55,
    });
  } catch (_) { /* chart not ready */ }
}

/**
 * Overlay the PINN-fitted circuit curve on the existing Plotly Nyquist chart.
 */
function _overlayPINNFit(report) {
  if (!report.pinn) return;
  if (typeof Plotly === 'undefined') return;

  const pi = report.pinn;
  const ci = report.circuit || { name: 'Randles' };
  const Rs = pi.Rs, Rct = pi.Rct, Cdl = pi.Cdl;

  // Simulate Randles (simplest) to add fitted overlay
  const freqs = Array.from({ length: 200 }, (_, i) =>
    0.01 * Math.pow(1e7, i / 199));

  const zReal = [], zImag = [];
  freqs.forEach(f => {
    const w = 2 * Math.PI * f;
    const denom = 1 + Math.pow(w * Rct * Cdl, 2);
    zReal.push(Rs + Rct / denom);
    zImag.push(Rct * w * Rct * Cdl / denom);   // -Z'' positive convention
  });

  const trace = {
    x: zReal, y: zImag,
    name: `PINN Fit (${ci.name})`,
    mode: 'lines', type: 'scatter',
    line: { color: '#a855f7', width: 2.5, dash: 'dot', shape: 'spline' },
  };

  try {
    Plotly.addTraces('plotly-chart', trace);
  } catch (_) { /* chart not ready */ }
}

// ── Styles ────────────────────────────────────────────────────────

function _injectStyles() {
  if (document.getElementById('ml-bridge-styles')) return;
  const style = document.createElement('style');
  style.id = 'ml-bridge-styles';
  style.textContent = `
      .btn-ml {
        background: linear-gradient(135deg, #6d28d9, #4f46e5);
        color: #fff; border: none; cursor: pointer;
        display: inline-flex; align-items: center; gap: 6px;
        padding: 5px 12px; border-radius: 6px; font-size: 12px; font-weight: 600;
        transition: opacity 0.2s;
      }
      .btn-ml:hover { opacity: 0.85; }
      .btn-ml-quick {
        background: var(--bg-elevated); color: var(--orange);
        border: 1px solid var(--orange); cursor: pointer;
        padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600;
        transition: background 0.2s;
      }
      .btn-ml-quick:hover { background: rgba(245,158,11,0.08); }
      .ml-panel-header {
        padding: 12px 16px 0;
        display: flex; align-items: center; gap: 8px;
      }
      .ml-loading {
        display: flex; align-items: center; gap: 10px;
        padding: 20px 16px; color: var(--text-secondary); font-size: 13px;
      }
      .ml-spinner {
        width: 18px; height: 18px; border: 2px solid var(--border);
        border-top-color: var(--accent); border-radius: 50%;
        animation: ml-spin 0.8s linear infinite;
      }
      @keyframes ml-spin { to { transform: rotate(360deg); } }
      .ml-error {
        display: flex; align-items: center; gap: 8px;
        padding: 14px 16px; color: var(--red, #ef4444); font-size: 12px;
        background: rgba(239,68,68,0.06); border: 1px solid rgba(239,68,68,0.2);
        border-radius: 8px; margin: 12px 16px;
      }
      .ml-results-panel {
        margin: 14px 16px 0;
        background: var(--bg-elevated); border: 1px solid var(--border);
        border-radius: 10px; overflow: hidden;
      }
      .ml-header {
        display: flex; align-items: center; gap: 8px;
        padding: 10px 14px; background: var(--bg-input);
        border-bottom: 1px solid var(--border);
      }
      .ml-title { font-size: 13px; font-weight: 600; color: var(--text-primary); }
      .ml-body {
        display: flex; gap: 0; padding: 0;
      }
      .ml-col {
        flex: 1; padding: 12px 14px;
        border-right: 1px solid var(--border-soft, var(--border));
      }
      .ml-col:last-child { border-right: none; }
      .ml-section-title {
        font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px;
        color: var(--text-muted); margin-bottom: 6px; font-weight: 600;
      }
      .ml-row {
        display: flex; align-items: baseline; gap: 6px;
        padding: 4px 0; border-bottom: 1px solid var(--border-soft, rgba(255,255,255,0.04));
        font-size: 12px;
      }
      .ml-row:last-child { border-bottom: none; }
      .ml-row-highlight { background: rgba(99,102,241,0.05); border-radius: 4px; padding: 4px 6px; }
      .ml-key { color: var(--text-secondary); min-width: 80px; font-family: 'JetBrains Mono', monospace; font-size: 11px; }
      .ml-val { color: var(--text-primary); font-weight: 600; font-family: 'JetBrains Mono', monospace; }
      .ml-subval { color: var(--text-muted); font-size: 10px; font-family: 'JetBrains Mono', monospace; }
      .ml-recommendation {
        padding: 10px 14px; background: var(--bg-deep);
        border-top: 1px solid var(--border);
      }
      .ml-rec-text {
        margin: 4px 0 0; font-size: 11px; color: var(--text-secondary);
        font-family: 'JetBrains Mono', monospace; white-space: pre-wrap; line-height: 1.5;
      }
      .ml-badge {
        font-size: 9px; font-weight: 700; letter-spacing: 0.5px;
        padding: 2px 6px; border-radius: 4px; text-transform: uppercase;
        font-family: 'JetBrains Mono', monospace;
      }
      .ml-badge-green  { background: rgba(16,185,129,0.15); color: #10b981; }
      .ml-badge-red    { background: rgba(239,68,68,0.15);  color: #ef4444; }
      .ml-badge-orange { background: rgba(245,158,11,0.15); color: #f59e0b; }
      .ml-badge-blue   { background: rgba(59,130,246,0.15); color: #3b82f6; }
      .ml-badge-yellow { background: rgba(250,204,21,0.15); color: #facc15; }
    `;
  document.head.appendChild(style);
}
