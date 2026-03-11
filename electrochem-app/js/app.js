/* ════════════════════════════════════════════════════
   Main Application Entry Point
   ════════════════════════════════════════════════════ */
import { TYPE_CONFIG, PARAMS_DICT, COLORS, CIRCUIT_MODELS } from './config.js';
import { calculateProperties, fitCircuitToData } from './calculations.js';
import { store } from './store.js'; // The state manager
import { renderEISLab, destroyEISLab } from './eis-lab.js';
import { runMLAnalysis, runQuickCheck, renderMLPanel } from './ml-bridge.js';

let eisLabActive = false;

/* ── DOM Elements ────────────────────────────────── */
const els = {
  header: document.getElementById('app-header'),
  sidebar: document.getElementById('app-sidebar'),
  main: document.getElementById('app-main'),
  eisLab: document.getElementById('eis-lab-panel'),
  toast: document.getElementById('toast'),
  sessionInput: document.getElementById('sessionFileInput'),
  csvInput: document.getElementById('csvFileInput')
};

/* ── Initialize UI ───────────────────────────────── */
function init() {
  renderHeader();
  renderSidebar();
  renderMain();

  // Wire global file inputs
  els.sessionInput.addEventListener('change', handleSessionImport);
  els.csvInput.addEventListener('change', handleCSVImport);

  // Subscribe to store updates to trigger re-renders
  store.subscribe(renderApp);

  // Initial render
  setTimeout(() => {
    store.setType('cv'); // trigger initial
  }, 50);
}

/* ── Render Header ───────────────────────────────── */
function renderHeader() {
  els.header.innerHTML = `
    <div class="header-left">
      <div class="logo-icon">⚡</div>
      <div class="logo-text">
        <h1>ElectroChem Lab</h1>
        <p>Reproducible Materials Analysis</p>
      </div>
      <span class="version-badge">v2.0-web</span>
    </div>
    <div class="header-right">
      <button class="btn btn-ghost btn-sm" id="btn-save-session">💾 Save Session</button>
      <button class="btn btn-ghost btn-sm" id="btn-load-session">📂 Load Session</button>
      <button class="btn btn-success btn-sm" id="btn-export-png">⬇ Export Plot</button>
    </div>
  `;

  document.getElementById('btn-save-session').onclick = () => store.exportSession();
  document.getElementById('btn-load-session').onclick = () => els.sessionInput.click();
  document.getElementById('btn-export-png').onclick = exportPlot;
}

/* ── Render Sidebar ──────────────────────────────── */
function renderSidebar() {
  const state = store.getState();
  const cfg = TYPE_CONFIG[state.type];

  // Analysis Type Selection
  let typesHtml = Object.entries(TYPE_CONFIG).map(([k, v]) => `
    <button class="type-btn ${k === state.type ? 'active' : ''}" data-type="${k}">
      <span class="type-dot" style="background:${getDotColor(k)}"></span>
      <span class="type-name">${v.title}</span>
      <span class="type-tag">${k.split('-')[0].toUpperCase()}</span>
    </button>
  `).join('');

  // Electrode Parameters for current mode
  let paramsHtml = '';
  if (cfg.params && cfg.params.length > 0) {
    paramsHtml = `
      <div class="sb-section">
        <div class="section-label">Electrode Parameters</div>
        <div class="form-group" style="display:grid; grid-template-columns: 1fr 1fr; gap:8px;">
          ${cfg.params.map(pKey => {
      const p = PARAMS_DICT[pKey];
      const val = state.params[pKey];
      return `
              <div class="form-item">
                <label>${p.label} <span class="unit">${p.unit}</span></label>
                <input type="number" class="param-input" data-key="${pKey}" value="${val}" step="any" />
              </div>
            `;
    }).join('')}
        </div>
      </div>
      <div class="sb-divider"></div>
    `;
  }

  // Data Input
  let dataHtml = `
    <div class="sb-section">
      <div class="section-label">Data Input</div>
      <div class="form-group">
        <input type="text" id="seriesNameInput" value="Series ${state.series.length + 1}" placeholder="Series Name" />
        <div class="hint-box">${cfg.hint}</div>
        <textarea id="dataRawInput" placeholder="Paste data here (X, Y per line)..."></textarea>
        <div class="form-row">
          <button class="btn btn-primary btn-md" id="btn-add-series" style="flex:2">＋ Add</button>
          <button class="btn btn-ghost btn-md" id="btn-load-sample" style="flex:1">Demo</button>
        </div>
        <div class="drop-zone" id="drop-csv">
          <div class="drop-icon">📂</div>
          Import CSV/TXT/Excel File
        </div>
      </div>
    </div>
  `;

  // Series List
  let seriesHtml = `
    <div class="sb-section">
      <div class="section-label">Active Series</div>
      <div class="series-list">
        ${state.series.length === 0 ? '<div class="empty-state">No data added</div>' :
      state.series.map((s, i) => `
            <div class="series-item ${s.visible ? '' : 'hidden-series'}" data-idx="${i}">
              <span class="series-dot" style="background:${s.color}"></span>
              <span class="series-name" title="${s.name}">${s.name}</span>
              <span class="series-pts">${s.xs.length}pt</span>
              <button class="series-del" data-idx="${i}">✕</button>
            </div>
          `).join('')}
      </div>
    </div>
  `;

  // Plot Toggles
  let togglesHtml = `
    <div class="sb-section">
      <div class="section-label">Display Options</div>
      <div class="form-group">
        <div class="toggle-row">
          <span>Show Grid</span>
          <label class="toggle"><input type="checkbox" id="tog-grid" ${state.style.showGrid ? 'checked' : ''}><span class="tog-slider"></span></label>
        </div>
        <div class="toggle-row">
          <span>Show Legend</span>
          <label class="toggle"><input type="checkbox" id="tog-leg" ${state.style.showLegend ? 'checked' : ''}><span class="tog-slider"></span></label>
        </div>
        <div class="toggle-row">
          <span>Smooth Lines</span>
          <label class="toggle"><input type="checkbox" id="tog-smooth" ${state.style.smoothLines ? 'checked' : ''}><span class="tog-slider"></span></label>
        </div>
        <div class="toggle-row">
          <span>Fill Under</span>
          <label class="toggle"><input type="checkbox" id="tog-fill" ${state.style.fillCurve ? 'checked' : ''}><span class="tog-slider"></span></label>
        </div>
      </div>
    </div>
  `;

  els.sidebar.innerHTML = `
    <div class="sb-section">
      <div class="section-label">Analysis Type</div>
      <div class="type-list">
        <button class="eis-lab-btn ${eisLabActive ? 'active' : ''}" id="btn-eis-lab">
          <span style="font-size:14px">⚡</span>
          <span style="flex:1;font-weight:600">EIS Lab</span>
          <span style="font-size:9px;font-family:'JetBrains Mono',monospace;border:1px solid #00d4aa;border-radius:4px;padding:1px 5px;color:#00d4aa">NEW</span>
        </button>
        ${typesHtml}
      </div>
    </div>
    <div class="sb-divider"></div>
    ${paramsHtml}
    ${dataHtml}
    <div class="sb-divider"></div>
    ${seriesHtml}
    <div class="sb-divider"></div>
    ${togglesHtml}
    <div style="height:30px"></div>
  `;

  // --- EIS Lab toggle ---
  document.getElementById('btn-eis-lab').onclick = () => {
    eisLabActive = true;
    els.main.style.display = 'none';
    els.eisLab.style.display = '';
    renderEISLab(els.eisLab);
    // Deactivate type buttons
    document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('btn-eis-lab').classList.add('active');
  };

  // --- Attach Handlers ---
  document.querySelectorAll('.type-btn').forEach(b => {
    b.onclick = () => {
      if (eisLabActive) {
        eisLabActive = false;
        destroyEISLab();
        els.eisLab.style.display = 'none';
        els.main.style.display = '';
      }
      document.getElementById('btn-eis-lab').classList.remove('active');
      store.setType(b.dataset.type);
    };
  });

  document.querySelectorAll('.param-input').forEach(inp => {
    inp.onchange = (e) => store.setParameter(e.target.dataset.key, e.target.value);
  });

  document.getElementById('btn-add-series').onclick = handleAddSeries;
  document.getElementById('btn-load-sample').onclick = handleLoadSample;

  const dropCSV = document.getElementById('drop-csv');
  dropCSV.onclick = () => els.csvInput.click();
  dropCSV.ondragover = (e) => { e.preventDefault(); dropCSV.classList.add('drag-over'); };
  dropCSV.ondragleave = () => dropCSV.classList.remove('drag-over');
  dropCSV.ondrop = (e) => {
    e.preventDefault(); dropCSV.classList.remove('drag-over');
    if (e.dataTransfer.files[0]) {
      els.csvInput.files = e.dataTransfer.files;
      handleCSVImport({ target: els.csvInput });
    }
  };

  document.querySelectorAll('.series-item').forEach(el => {
    el.onclick = (e) => {
      if (e.target.classList.contains('series-del')) {
        store.removeSeries(parseInt(e.target.dataset.idx, 10));
      } else {
        store.toggleSeries(parseInt(el.dataset.idx, 10));
      }
    };
  });

  ['tog-grid', 'tog-leg', 'tog-smooth', 'tog-fill'].forEach(id => {
    const el = document.getElementById(id);
    const key = {
      'tog-grid': 'showGrid', 'tog-leg': 'showLegend',
      'tog-smooth': 'smoothLines', 'tog-fill': 'fillCurve'
    }[id];
    el.onchange = () => store.setStyle(key, el.checked);
  });
}

/* ── Render Main Panel ───────────────────────────── */
function renderMain() {
  const state = store.getState();
  const cfg = TYPE_CONFIG[state.type];

  // Circuit model selector (only shown for eis-nyquist)
  const isNyquist = state.type === 'eis-nyquist';
  const isEIS = isNyquist || state.type === 'eis-bode';
  const mlBtnHtml = isEIS ? `
    <button class="btn btn-ghost btn-sm" id="btn-ml-quick" style="color:#a78bfa; border-color:#a78bfa40;">⚡ KK+Anomaly</button>
    <button class="btn btn-ghost btn-sm" id="btn-ml-full"  style="color:#a78bfa; border-color:#a78bfa40; margin-left:2px;">🤖 ML Analysis</button>
  ` : '';
  const circuitSelHtml = isNyquist ? `
    <select id="circuit-model-sel" style="padding:4px 8px; font-size:11px; background:var(--bg-deep); border:1px solid var(--border); color:var(--text-primary); border-radius:6px; outline:none; cursor:pointer; margin-left:8px;">
      ${Object.entries(CIRCUIT_MODELS).map(([k, v]) => `
        <option value="${k}" ${k === state.circuitModel ? 'selected' : ''}>${v.title} — ${v.desc}</option>
      `).join('')}
    </select>
    <button class="btn btn-ghost btn-sm" id="btn-fit-circuit" style="margin-left:4px; display:inline-flex; gap:4px; color:var(--orange);">
      ⚡ Fit Circuit
    </button>
  ` : '';

  els.main.innerHTML = `
    <div class="plot-toolbar">
      <div class="toolbar-left">
        <div class="toolbar-title" id="t-title">${cfg.title}</div>
        <div class="toolbar-sub" id="t-sub">${cfg.subtitle}</div>
      </div>
      <div class="toolbar-right">
        <button class="btn btn-ghost btn-sm" id="btn-zoom-reset">⟳ Zoom Reset</button>
        <button class="btn btn-ghost btn-sm" id="btn-log-x">log X</button>
        <button class="btn btn-ghost btn-sm" id="btn-log-y">log Y</button>
        ${circuitSelHtml}
        ${mlBtnHtml}
        <button class="btn btn-purple btn-sm" id="btn-run-calc" style="margin-left:8px; display:inline-flex; gap:6px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v7.31"/><path d="M14 9.3V1.99"/><path d="M8.5 2h7"/><path d="M14 9.3a6.5 6.5 0 1 1-4 0"/><path d="M5.52 16h12.96"/></svg>
          Calculate Properties
        </button>
      </div>
    </div>
    <div class="chart-container" id="chart-cont">
      <div id="plotly-chart"></div>
      <div class="stats-bar" id="statsBar"></div>
      <div id="results-mount"></div>
    </div>
  `;

  document.getElementById('btn-zoom-reset').onclick = () => Plotly.relayout('plotly-chart', { 'xaxis.autorange': true, 'yaxis.autorange': true });
  document.getElementById('btn-log-x').onclick = () => store.setLogScale('X', !store.getState().logX);
  document.getElementById('btn-log-y').onclick = () => store.setLogScale('Y', !store.getState().logY);
  document.getElementById('btn-run-calc').onclick = executeCalculations;
  if (isNyquist) {
    document.getElementById('circuit-model-sel').onchange = (e) => store.setCircuitModel(e.target.value);
    document.getElementById('btn-fit-circuit').onclick = executeCircuitFit;
  }
  if (isEIS) {
    document.getElementById('btn-ml-quick').onclick = () => runQuickCheck(store.getState());
    document.getElementById('btn-ml-full').onclick  = () => {
      const st = store.getState();
      const vis = st.series.filter(s => s.visible);
      const calcRes = vis.length ? calculateProperties(st.type, vis[0], st.params) : null;
      renderMLPanel(st);
      runMLAnalysis(st, calcRes);
    };
  }

  // Update log toggle buttons styling
  document.getElementById('btn-log-x').style.background = state.logX ? 'var(--accent-dim)' : '';
  document.getElementById('btn-log-y').style.background = state.logY ? 'var(--accent-dim)' : '';

  drawPlotlyChart(state, cfg);
  renderStatsBar(state);
  renderResultsPanel(state, cfg);
}

/* ── Central Re-render ───────────────────────────── */
function renderApp(snapshot) {
  // Re-render components with fresh state
  renderSidebar();
  renderMain();
}

/* ── Plotly Drawing ──────────────────────────────── */
function drawPlotlyChart(state, cfg) {
  const { series, style, logX, logY } = state;
  const vis = series.filter(s => s.visible);
  const isBode = state.type === 'eis-bode';

  const traces = [];

  vis.forEach(s => {
    traces.push({
      x: s.xs, y: s.ys, name: s.name + (isBode ? ' |Z|' : ''),
      mode: 'lines', type: 'scatter',
      line: { color: s.color, width: 2.5, shape: style.smoothLines ? 'spline' : 'linear' },
      fill: style.fillCurve ? 'tozeroy' : 'none',
      fillcolor: hexToRgba(s.color, 0.08),
      marker: { size: 6 }
    });

    // Bode phase extraction
    if (isBode && s.zs && s.zs.length) {
      traces.push({
        x: s.xs, y: s.zs.map(v => -Math.abs(v)), name: s.name + ' Phase',
        mode: 'lines', type: 'scatter', yaxis: 'y2',
        line: { color: s.color, width: 2, dash: 'dot', shape: style.smoothLines ? 'spline' : 'linear' }
      });
    }
  });

  // Overlay simulated circuit fit trace (for Nyquist)
  if (state.type === 'eis-nyquist' && state.circuitFit) {
    const fit = state.circuitFit;
    traces.push({
      x: fit.simZreal, y: fit.simZimag,
      name: `${fit.modelTitle} Fit`,
      mode: 'lines', type: 'scatter',
      line: { color: '#f59e0b', width: 3, dash: 'dash', shape: 'spline' },
      marker: { size: 0 }
    });
  }

  const axisStyle = (title, isLogArg) => ({
    title: { text: title, font: { size: 13, color: '#7c93b0' } },
    tickfont: { size: 11, color: '#5b6b80', family: 'JetBrains Mono' },
    gridcolor: style.showGrid ? '#1c2840' : 'transparent',
    zerolinecolor: style.zeroLines ? '#263c6a' : 'transparent',
    zerolinewidth: 1.5,
    linecolor: '#1c2840', linewidth: 1, type: isLogArg ? 'log' : 'linear',
    ticks: 'outside', ticklen: 5, tickcolor: '#1c2840'
  });

  const layout = {
    paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
    font: { family: 'Inter, sans-serif', color: '#7c93b0' },
    margin: { l: 65, r: isBode ? 65 : 25, t: 40, b: 50 },
    xaxis: axisStyle(isBode ? (logX ? cfg.xLabel : cfg.xLabel + ' (log scale rec.)') : cfg.xLabel, isBode ? true : logX),
    yaxis: axisStyle(cfg.yLabel, logY),
    ...(isBode ? {
      yaxis2: { ...axisStyle('Phase (°)', false), overlaying: 'y', side: 'right' }
    } : {}),
    legend: {
      bgcolor: 'rgba(13,17,23,0.85)', bordercolor: '#1c2840', borderwidth: 1,
      font: { size: 11 }, orientation: 'h', x: 0.02, y: 1.05
    },
    showlegend: style.showLegend,
    hovermode: 'closest',
    hoverlabel: { bgcolor: '#131921', bordercolor: '#263c6a', font: { family: 'JetBrains Mono', color: '#dde6f0', size: 12 } }
  };

  const config = { responsive: true, displaylogo: false, modeBarButtonsToRemove: ['select2d', 'lasso2d'] };

  // Use react API rather than clean newPlot if div already has chart to maintain zoom etc
  Plotly.react('plotly-chart', traces, layout, config);
}

/* ── Result & Calculations logic ─────────────────── */
function executeCalculations() {
  const state = store.getState();
  const vis = state.series.filter(s => s.visible);
  if (vis.length === 0) {
    showToast('Add a data series first', 'error');
    return;
  }

  const multi = [];
  for (const s of vis) {
    const res = calculateProperties(state.type, s, state.params);
    if (res) multi.push({ seriesName: s.name, color: s.color, blocks: res });
  }

  if (multi.length > 0) {
    store.setResults({ isMulti: multi.length > 1, data: multi });
    showToast('Calculations complete', 'success');
  } else {
    showToast('Calculation failed for this data format', 'error');
  }
}

function executeCircuitFit() {
  const state = store.getState();
  const vis = state.series.filter(s => s.visible);
  if (vis.length === 0) {
    showToast('Add a Nyquist data series first', 'error');
    return;
  }
  const s = vis[0]; // fit to first visible series
  const fit = fitCircuitToData(state.circuitModel, s.xs, s.ys, s.zs);
  if (fit) {
    store.setCircuitFit(fit);
    showToast(`Circuit fitted: ${fit.modelTitle} (RMSE=${fit.rmse.toFixed(2)})`, 'success');
  } else {
    showToast('Circuit fitting failed', 'error');
  }
}

function renderResultsPanel(state, cfg) {
  const mount = document.getElementById('results-mount');
  if (!state.results) {
    mount.innerHTML = '';
    return;
  }

  if (state.results.isMulti) {
    renderMultiResults(state.results.data, cfg, state, mount);
  } else {
    renderSingleResult(state.results.data[0], cfg, state, mount);
  }
}

function renderSingleResult(resData, cfg, state, mount) {
  const { seriesName, blocks } = resData;

  // Render a snapshot of parameters used
  let paramsSnap = '';
  if (cfg.params && cfg.params.length > 0) {
    paramsSnap = `
      <div class="params-snapshot" style="width:220px; flex-shrink:0;">
        <div class="ps-title">Used Parameters</div>
        ${cfg.params.map(k => `
          <div class="ps-row">
            <span class="ps-key">${PARAMS_DICT[k].label}</span>
            <span class="ps-val">${state.params[k]} <span style="font-size:8px;color:#3d5270">${PARAMS_DICT[k].unit}</span></span>
          </div>
        `).join('')}
      </div>
    `;
  }

  const resHtml = blocks.map(b => `
    <div class="result-section">
      <div class="result-section-title">${b.title}</div>
      <div class="results-grid">
        ${b.results.map(r => `
          <div class="result-card">
            <div class="rc-header">
              <div class="rc-icon" style="background:var(--${r.color}-dim); color:var(--${r.color})">✦</div>
              <div>
                <div class="rc-label">${r.label}</div>
                <div class="rc-desc">${r.desc}</div>
              </div>
            </div>
            <div style="margin-top:2px;">
              <span class="rc-value" style="color:var(--${r.color})">${r.value}</span>
              <span class="rc-unit">${r.unit}</span>
            </div>
            <div style="margin-top:auto; padding-top:6px;">
              <span class="rc-formula">${r.formula}</span>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');

  mount.innerHTML = `
    <div class="results-panel">
      <div class="results-header">
        <div class="results-title">
          <span style="font-size:18px">🧪</span> 
          Properties: <span style="color:var(--accent-light)">${seriesName}</span>
        </div>
      </div>
      <div class="results-body" style="display:flex; gap:20px; flex-direction:row; align-items:flex-start;">
        <div style="flex:1; display:flex; flex-direction:column; gap:20px;">
          ${resHtml}
        </div>
        ${paramsSnap}
      </div>
    </div>
    ${renderCircuitFitPanel(state)}
  `;
}

function renderCircuitFitPanel(state) {
  const fit = state.circuitFit;
  if (!fit) return '';

  const paramRows = fit.paramKeys.map(k => {
    const val = fit.params[k];
    const display = (typeof val === 'number') ? (Math.abs(val) < 0.01 || Math.abs(val) > 1e4 ? val.toExponential(3) : val.toFixed(4)) : val;
    return `
      <div class="ps-row">
        <span class="ps-key">${k}</span>
        <span class="ps-val" style="color:var(--accent-light)">${display}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="results-panel" style="margin-top:16px; border-color: var(--orange);">
      <div class="results-header">
        <div class="results-title">
          <span style="font-size:18px">⚡</span>
          Equivalent Circuit Fit: <span style="color:var(--orange)">${fit.modelTitle}</span>
          <span style="font-size:11px; color:var(--text-muted); margin-left:8px;">${fit.modelDesc}</span>
        </div>
      </div>
      <div class="results-body" style="display:flex; gap:20px; flex-direction:row; align-items:flex-start; flex-wrap:wrap;">
        
        <!-- Circuit Diagram -->
        <div style="background:var(--bg-deep); border:1px solid var(--border); border-radius:8px; padding:16px 20px; min-width:280px; font-family:'JetBrains Mono', monospace; font-size:13px; color:var(--orange); white-space:pre; line-height:1.6;">
          <div style="font-size:10px; text-transform:uppercase; letter-spacing:0.5px; color:var(--text-muted); margin-bottom:8px; font-family:Inter,sans-serif;">Circuit Diagram</div>
          ${fit.diagram.split('\n').join('<br>')}
        </div>

        <!-- Fitted Parameters -->
        <div class="params-snapshot" style="width:200px; flex-shrink:0;">
          <div class="ps-title">Fitted Parameters</div>
          ${paramRows}
        </div>

        <!-- Goodness of Fit -->
        <div style="display:flex; flex-direction:column; gap:10px;">
          <div class="result-card" style="min-width:160px;">
            <div class="rc-header">
              <div class="rc-icon" style="background:var(--green-dim); color:var(--green)">✓</div>
              <div>
                <div class="rc-label">RMSE</div>
                <div class="rc-desc">Root Mean Square Error</div>
              </div>
            </div>
            <div style="margin-top:2px;">
              <span class="rc-value" style="color:var(--green)">${fit.rmse.toFixed(3)}</span>
              <span class="rc-unit">Ω</span>
            </div>
          </div>
          <div class="result-card" style="min-width:160px;">
            <div class="rc-header">
              <div class="rc-icon" style="background:var(--purple-dim); color:var(--purple)">χ²</div>
              <div>
                <div class="rc-label">χ²</div>
                <div class="rc-desc">Normalized Sum of Squares</div>
              </div>
            </div>
            <div style="margin-top:2px;">
              <span class="rc-value" style="color:var(--purple)">${fit.chi2.toFixed(3)}</span>
              <span class="rc-unit">Ω²</span>
            </div>
          </div>
        </div>

      </div>
    </div>
  `;
}

function renderMultiResults(data, cfg, state, mount) {
  // Collect all properties across all series
  const props = {};
  data.forEach((d, i) => {
    d.blocks.forEach(b => {
      b.results.forEach(r => {
        if (!props[r.label]) props[r.label] = { desc: r.desc, unit: r.unit, dataX: [], dataY: [], colors: [] };
        props[r.label].dataX.push(d.seriesName || `Series ${i + 1}`);
        props[r.label].dataY.push(r._raw);
        props[r.label].colors.push(d.color);
      });
    });
  });

  const propKeys = Object.keys(props);

  // HTML structure
  let tableHeaders = `<th style="text-align:left;">Series</th>` + propKeys.map(k => `<th>${k} <br><span style="font-size:9px;color:var(--text-muted)">${props[k].unit}</span></th>`).join('');

  let tableRows = data.map((d, i) => {
    let name = d.seriesName || `Series ${i + 1}`;
    let cells = propKeys.map(k => {
      let val = '-';
      d.blocks.forEach(b => b.results.forEach(r => { if (r.label === k) val = r.value; }));
      return `<td>${val}</td>`;
    }).join('');
    return `<tr><td style="color:${d.color}; font-weight:600; text-align:left;">${name}</td>${cells}</tr>`;
  }).join('');

  let options = propKeys.map(k => `<option value="${k}">${props[k].desc} (${k})</option>`).join('');

  mount.innerHTML = `
    <div class="results-panel" style="margin-top:20px;">
      <div class="results-header">
        <div class="results-title">
          <span style="font-size:18px">📈</span> 
          Trend Analysis: <span style="color:var(--accent-light)">${data.length} Series Comparison</span>
        </div>
      </div>
      <div class="results-body" style="display:flex; flex-direction:column; gap:20px;">
         
         <!-- Chart Tools -->
         <div style="display:flex; gap:10px; align-items:center; background:var(--bg-elevated); padding:12px 16px; border-radius:8px; border:1px solid var(--border);">
            <label style="font-size:12px; color:var(--text-secondary); font-weight:600;">Plot Metric vs. Series:</label>
            <select id="trend-metric-sel" style="width:250px; padding:6px 10px; font-size:12px; background:var(--bg-deep); border:1px solid var(--border); color:var(--text-primary); border-radius:6px; outline:none; cursor:pointer;">
               ${options}
            </select>
            <div style="flex:1"></div>
            <div style="font-size:11px; color:var(--text-muted);">Select a metric (e.g. Current, Potential) to view its distribution across all visible series.</div>
         </div>
         
         <!-- Trend Chart -->
         <div id="trend-plotly-chart" style="width:100%; height:320px; border:1px solid var(--border); border-radius:8px; background:var(--bg-elevated); overflow:hidden;"></div>
         
         <!-- Comparison Table -->
         <div style="overflow-x:auto; border:1px solid var(--border); border-radius:8px; background:var(--bg-elevated);">
            <table class="trend-table" style="width:100%; border-collapse:collapse; text-align:right; font-size:12px; font-family:'JetBrains Mono', monospace;">
               <thead style="background:var(--bg-input); border-bottom:1px solid var(--border); font-family:'Inter', sans-serif;">
                 <tr>${tableHeaders}</tr>
               </thead>
               <tbody>
                 ${tableRows}
               </tbody>
            </table>
         </div>

      </div>
    </div>
    <style>
       .trend-table th, .trend-table td { padding: 8px 12px; }
       .trend-table td { border-bottom: 1px solid var(--border-soft); }
       .trend-table tbody tr:hover { background: var(--bg-hover); }
       .trend-table th { color: var(--text-secondary); font-weight:600; text-transform:uppercase; font-size:10px; letter-spacing:0.5px; }
    </style>
    `;

  // Make chart globally updatable
  window._updateTrendChart = function (key) {
    const p = props[key];
    const trace = {
      x: p.dataX, y: p.dataY,
      type: 'scatter', mode: 'lines+markers',
      marker: { color: p.colors, size: 10, line: { color: '#131921', width: 1.5 } },
      line: { color: 'rgba(124, 147, 176, 0.4)', width: 2, dash: 'dot', shape: 'spline' }
    };
    const layout = {
      paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
      margin: { l: 60, r: 30, t: 40, b: 80 },
      font: { family: 'Inter', color: '#7c93b0' },
      title: { text: `<b>${p.desc}</b> vs. Series`, font: { size: 14, color: '#dde6f0' } },
      xaxis: { tickangle: 30, tickfont: { size: 11, family: 'JetBrains Mono' }, gridcolor: '#1c2840' },
      yaxis: { title: `${key} (${p.unit})`, gridcolor: '#1c2840', zerolinecolor: '#263c6a' },
      hovermode: 'closest'
    };
    Plotly.newPlot('trend-plotly-chart', [trace], layout, { displayModeBar: false, responsive: true });
  };

  const sel = document.getElementById('trend-metric-sel');
  sel.onchange = (e) => window._updateTrendChart(e.target.value);

  // Initial draw
  if (propKeys.length > 0) {
    setTimeout(() => window._updateTrendChart(propKeys[0]), 50);
  }
}

function renderStatsBar(state) {
  const bar = document.getElementById('statsBar');
  const vis = state.series.filter(s => s.visible);
  if (vis.length === 0) { bar.innerHTML = ''; return; }

  const xs = vis.flatMap(s => s.xs), ys = vis.flatMap(s => s.ys);
  const minV = Math.min(...xs).toFixed(3), maxV = Math.max(...xs).toFixed(3);
  const minI = Math.min(...ys).toFixed(3), maxI = Math.max(...ys).toFixed(3);
  const pts = xs.length;

  bar.innerHTML = `
    <div class="stat-card"><div class="stat-label">Data Points</div><div class="stat-value" style="color:var(--accent-light)">${pts}</div></div>
    <div class="stat-card"><div class="stat-label">X Min</div><div class="stat-value" style="color:var(--orange)">${minV}</div></div>
    <div class="stat-card"><div class="stat-label">X Max</div><div class="stat-value" style="color:var(--orange)">${maxV}</div></div>
    <div class="stat-card"><div class="stat-label">Y Min</div><div class="stat-value" style="color:var(--green)">${minI}</div></div>
    <div class="stat-card"><div class="stat-label">Y Max</div><div class="stat-value" style="color:var(--green)">${maxI}</div></div>
    `;
}

/* ── Data handling utils ─────────────────────────── */
function parseRawText(raw) {
  const rows = raw.trim().split('\n').filter(r => r.trim());
  const xs = [], ys = [], zs = [];
  for (const row of rows) {
    const cols = row.trim().split(/[\t,;]+/).map(Number);
    if (cols.length >= 2 && cols.every(c => !isNaN(c))) {
      xs.push(cols[0]); ys.push(cols[1]);
      if (cols[2] !== undefined && !isNaN(cols[2])) zs.push(cols[2]);
    }
  }
  return { xs, ys, zs };
}

function handleAddSeries() {
  const raw = document.getElementById('dataRawInput').value;
  if (!raw.trim()) { showToast('Paste data first', 'error'); return; }

  const { xs, ys, zs } = parseRawText(raw);
  if (!xs.length) { showToast('Format error. Need 2 columns.', 'error'); return; }

  const name = document.getElementById('seriesNameInput').value;
  const state = store.getState();
  const color = COLORS[state.series.length % COLORS.length];

  store.addSeries({ name, xs, ys, zs, color, visible: true });
  document.getElementById('dataRawInput').value = '';
  showToast(`Added '${name}'(${xs.length} pts)`, 'success');
}

function handleLoadSample() {
  const state = store.getState();
  const cfg = TYPE_CONFIG[state.type];
  const txt = cfg.sample.map(r => r.join('\t')).join('\n');
  document.getElementById('dataRawInput').value = txt;
  document.getElementById('seriesNameInput').value = 'Sample - ' + cfg.title.split(' ')[0];
  showToast('Sample dataset ready. Click + Add', 'info');
}

function handleCSVImport(e) {
  const file = e.target.files[0];
  if (!file) return;

  const ext = file.name.split('.').pop().toLowerCase();

  if (ext === 'xlsx' || ext === 'xls') {
    const reader = new FileReader();
    reader.onload = function (evt) {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (json.length === 0) { showToast('Empty Excel file', 'error'); return; }

        let maxCols = 0;
        json.forEach(r => { if (r.length > maxCols) maxCols = r.length });
        if (maxCols < 2) { showToast('Formatting error in Excel. Need at least 2 columns.', 'error'); return; }

        const state = store.getState();
        const colsPerSeries = (state.type === 'eis-nyquist' || state.type === 'eis-bode') ? 3 : 2;

        let importedCount = 0;
        for (let c = 0; c < maxCols; c += colsPerSeries) {
          if (c + 1 >= maxCols) break;

          let name = file.name.replace(/\.[^/.]+$/, "");
          if (c > 0) name += ` (Col ${c + 1}-${Math.min(c + colsPerSeries, maxCols)})`;

          // Attempt to find a long label header in first 3 rows for these columns
          for (let rIdx = 0; rIdx < Math.min(3, json.length); rIdx++) {
            let potentialName = json[rIdx][c] || json[rIdx][c + 1];
            if (typeof potentialName === 'string' && potentialName.length > 5 && !potentialName.toLowerCase().includes('potential') && !potentialName.toLowerCase().includes('current')) {
              name = potentialName.trim();
              break;
            }
          }

          const xs = [], ys = [], zs = [];
          json.forEach(r => {
            if (r.length > c + 1) {
              let x = parseFloat(r[c]);
              let y = parseFloat(r[c + 1]);
              if (!isNaN(x) && !isNaN(y)) {
                xs.push(x);
                ys.push(y);
                if (colsPerSeries === 3 && r.length > c + 2) {
                  let z = parseFloat(r[c + 2]);
                  if (!isNaN(z)) zs.push(z);
                }
              }
            }
          });

          if (xs.length > 5) {
            const color = COLORS[(state.series.length + importedCount) % COLORS.length];
            store.addSeries({ name, xs, ys, zs, color, visible: true });
            importedCount++;
          }
        }

        if (importedCount > 0) {
          showToast(`Successfully extracted ${importedCount} series from Excel`, 'success');
        } else {
          showToast('Could not find numerical data columns in Excel', 'error');
        }
      } catch (err) {
        console.error(err);
        showToast('Error reading Excel file', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
    return;
  }

  Papa.parse(file, {
    skipEmptyLines: true,
    complete(res) {
      const parsed = res.data.filter(r => r.length >= 2 && !isNaN(parseFloat(r[0])));
      const xs = [], ys = [], zs = [];
      parsed.forEach(r => {
        xs.push(parseFloat(r[0])); ys.push(parseFloat(r[1]));
        if (r[2]) zs.push(parseFloat(r[2]));
      });
      if (!xs.length) { showToast('Formatting error in CSV', 'error'); return; }
      const state = store.getState();
      const color = COLORS[state.series.length % COLORS.length];
      store.addSeries({
        name: file.name.replace(/\.[^/.]+$/, ""),
        xs, ys, zs, color, visible: true
      });
      showToast(`Imported ${file.name} `, 'success');
    }
  });
  e.target.value = ''; // clear input
}

function handleSessionImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (re) => {
    if (store.importSession(re.target.result)) {
      showToast('Session restored successfully!', 'success');
    } else {
      showToast('Invalid session file format.', 'error');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

/* ── Utilities ───────────────────────────────────── */
let toastTimeout;
function showToast(msg, type = 'info') {
  const t = els.toast;
  t.textContent = msg;
  t.className = 'show ' + type;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { t.className = ''; }, 3000);
}

function hexToRgba(hex, a) {
  const bg = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(bg >> 16) & 255}, ${(bg >> 8) & 255},${bg & 255},${a})`;
}

function getDotColor(type) {
  const map = { 'cv': '#3b82f6', 'lsv': '#10b981', 'eis-nyquist': '#8b5cf6', 'eis-bode': '#f59e0b', 'gcd': '#06b6d4', 'ca': '#ef4444' };
  return map[type] || '#fff';
}

function exportPlot() {
  Plotly.downloadImage('plotly-chart', {
    format: 'png', scale: 3,
    filename: `ElectroChemLab_${store.getState().type}_${Date.now()} `
  });
}

// ── Boot ──
init();
