/* ════════════════════════════════════════════════════
   Central State Store (Vanilla JS class-based)
   ════════════════════════════════════════════════════ */
import { PARAMS_DICT } from './config.js';

class Store {
    constructor() {
        this.state = {
            type: 'cv',
            series: [],
            params: this.getDefaultParams(),
            results: null, // latest calculation results
            circuitModel: 'randles', // selected equivalent circuit model
            circuitFit: null, // simulated overlay data + fit metrics
            logX: false,
            logY: false,
            style: {
                showGrid: true, showLegend: true,
                smoothLines: false, zeroLines: true, fillCurve: false
            },
            history: [] // session history
        };
        this.listeners = [];
    }

    getDefaultParams() {
        const p = {};
        for (const [k, v] of Object.entries(PARAMS_DICT)) p[k] = v.default;
        return p;
    }

    // Subscribe to changes
    subscribe(fn) {
        this.listeners.push(fn);
        return () => { this.listeners = this.listeners.filter(l => l !== fn); };
    }

    // Notify listeners
    notify() {
        // Clone state so consumers can't directly mutate
        const snapshot = JSON.parse(JSON.stringify(this.state));
        this.listeners.forEach(fn => fn(snapshot));
    }

    // Action: Set analysis type
    setType(type) {
        this.state.type = type;
        this.state.logX = false;
        this.state.logY = false;
        this.state.results = null; // clear results
        this.state.circuitFit = null;
        this.notify();
    }

    // Action: Set circuit model
    setCircuitModel(key) {
        this.state.circuitModel = key;
        this.state.circuitFit = null;
        this.notify();
    }

    // Action: Set circuit fit data
    setCircuitFit(fitData) {
        this.state.circuitFit = fitData;
        this.notify();
    }

    // Action: Add data series
    addSeries(seriesObj) {
        this.state.series.push(seriesObj);
        this.notify();
    }

    // Action: Remove series
    removeSeries(idx) {
        this.state.series.splice(idx, 1);
        this.notify();
    }

    // Action: Toggle series visibility
    toggleSeries(idx) {
        this.state.series[idx].visible = !this.state.series[idx].visible;
        this.notify();
    }

    clearSeries() {
        this.state.series = [];
        this.state.results = null;
        this.notify();
    }

    // Action: Update a specific parameter
    setParameter(key, value) {
        this.state.params[key] = parseFloat(value) || 0;
        this.notify(); // maybe don't trigger full re-render on every keystroke, but fine for simple app
    }

    // Action: Set calculation results
    setResults(res) {
        this.state.results = res;
        // Log to history
        if (res) {
            this.state.history.unshift({
                id: Date.now(),
                type: this.state.type,
                time: new Date().toLocaleTimeString(),
                numSeries: this.state.series.filter(s => s.visible).length,
                paramsSnapshot: { ...this.state.params },
                results: res
            });
            if (this.state.history.length > 50) this.state.history.pop();
        }
        this.notify();
    }

    // Action: Update plot styles/toggles
    setStyle(key, val) {
        this.state.style[key] = val;
        this.notify();
    }

    setLogScale(axis, val) {
        if (axis === 'X') this.state.logX = val;
        else this.state.logY = val;
        this.notify();
    }

    // Action: Save session state
    exportSession() {
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.state));
        const a = document.createElement('a');
        a.href = dataStr;
        a.download = `electrochem_session_${Date.now()}.json`;
        a.click();
    }

    // Action: Load session state
    importSession(jsonStr) {
        try {
            const parsed = JSON.parse(jsonStr);
            if (parsed.type && parsed.series && parsed.params) {
                this.state = parsed;
                this.notify();
                return true;
            }
            return false;
        } catch (e) {
            console.error(e);
            return false;
        }
    }

    getState() {
        return this.state;
    }
}

export const store = new Store();
