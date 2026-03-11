# ElectroChem Lab ⚡

**ElectroChem Lab** is a browser-based, standalone application designed for the rapid visualization and analysis of electrochemical data. 

Built with reproducibility and ease-of-use in mind, it operates entirely client-side without any server dependencies. You can simply open the `ElectroChemLab_Distributable.html` file in any modern web browser to plot data and automatically calculate critical material properties across various analysis paradigms.

---

## 🌟 Key Features

*   **No Installation Required:** A fully bundled, single-file HTML application. Double-click to run. No Python, Node.js, or backend servers needed.
*   **Multi-Format Data Import:**
    *   Drag and drop `.csv` and `.txt` files.
    *   **Native Excel Support (`.xlsx`, `.xls`):** The app intelligently parses side-by-side datasets (e.g., Column A/B for Series 1, C/D for Series 2), automatically extracting column headers for series names.
    *   Direct copy-paste from OriginLab or Excel.
*   **Automated Electrochemical Engine:** Instantly derive specific capacitance, energy density, resistance parameters, and electrocatalytic metrics. Formulas and intermediate parameters are permanently logged on-screen alongside results.
*   **Trend Analysis Engine:** When comparing multiple experimental conditions (e.g., different electrolyte concentrations), automatically extract calculated values into a comparative table and interactive trend plot. 
*   **Session Management:** Save your entire workspace (data, colors, plot settings, and electrode parameters) to a `.json` file and load it back instantly.
*   **Publication-Ready Exports:** Export high-resolution Plotly charts directly to `.png`.

---

## 🚀 Getting Started

1.  **Open the App**: Double-click `ElectroChemLab_Distributable.html` in your file explorer. It will open in your default browser natively (Chrome, Edge, Firefox, Safari).
2.  **Select Workflow**: Use the left sidebar to choose your analysis archetype (CV, GCD, EIS, etc.).
3.  **Configure Parameters**: Fill out the physical properties of your experiment under **Electrode Parameters** (Mass, Area, Scan Rate...) *before* running calculations, as these values mathematically dictate the output values.
4.  **Import Data**: Drag your `.xlsx` multi-column spreadsheet, `.csv` file, or simply paste your raw data into the text box and hit "+ Add".
5.  **Compute**: Click the purple **Calculate Properties** button at the top right of the chart to execute the mathematical engine and generate the Trend comparison panels below.
6.  **Save Work**: Use the "Save Session" button in the header at any time to freeze your configuration and data to disk.

---

## ⚗️ Calculations & Formulas

ElectroChem Lab enforces mathematical transparency. Below is the documentation of how properties are calculated across the 6 supported analysis types, alongside the physical parameters required from the sidebar.

### 1. Cyclic Voltammetry (CV)
*   **Specific Capacitance (Cs)**: 
    *Cs = ∫|I|dV / (2 * v * ΔV * m)*
    *   **Parameter v**: Scan Rate (`mV/s`, automatically scaled to `V/s` in logic)
    *   **Parameter ΔV**: Potential Window (`V`)
    *   **Parameter m**: Electrode Mass (`mg`, converted to `g`)
    *   **Unit**: `F/g`
*   **Peak Analysis**: Automatically finds Anodic (E_pa, I_pa) and Cathodic (E_pc, I_pc) peak potentials and currents. Computes Peak Separation (ΔEp).

### 2. Galvanostatic Charge/Discharge (GCD)
*   **Specific Capacitance (Cs)**:
    *Cs = (I_app * Δt_d) / (ΔV * m)*
    *   **Parameter I_app**: Applied Current (`mA`, converted to `A`)
    *   **Parameter ΔV**: Potential Window (`V`)
    *   **Parameter m**: Electrode Mass (`mg`, converted to `g`)
    *   *Note: Δt_d is the discharge time duration automatically extracted from the curve.*
*   **Energy Density (E)**:
    *E = (0.5 * Cs * ΔV^2) / 3.6*  [Wh/kg]
*   **Power Density (P)**:
    *P = E / (Δt_d / 3600)*  [W/kg]
*   **Coulombic Efficiency (η)**: *η = t_discharge / t_charge*

### 3. Electrochemical Impedance Spectroscopy (EIS) — Nyquist
*   **Solution Resistance (R_s)**: High-frequency real impedance intercept (Z' minimum).
*   **Charge Transfer Resistance (R_ct)**: Diameter of the primary semi-circle. 
*   **Ionic Conductivity (σ)**:
    *σ = L / (R_s * A)*  [S/cm]
    *   **Parameter L**: Separator/Electrode Thickness (`cm`)
    *   **Parameter A**: Geometric Area (`cm²`)

### 4. EIS — Bode Plot
Extracts Impedance Magnitude (|Z|) and Phase Angle at exactly 1 Hz. 
*   **Effective Low-Freq Conductivity (σ_eff)**:
    *σ_eff = L / (|Z|_1Hz * A)*  [S/cm]
    *   **Parameter L**: Thickness (`cm`)
    *   **Parameter A**: Geometric Area (`cm²`)

### 5. Linear Sweep Voltammetry (LSV)
Primarily used for electrocatalytic profiling (e.g., ORR, OER).
*   **Onset Potential (E_onset)**: Potential where |J| >= 5% of the limiting current density.
*   **Half-Wave Potential (E_1/2)**: Potential where |J| >= 50% of limiting current.
*   **Limiting Current (|J_max|)**: Maximum observed current density magnitude.

### 6. Chronoamperometry (CA)
*   **Cottrell Analysis**: The plot linearly regresses Current (I) vs. t^(-1/2).
    *D = (slope * √π / (n * F * A * C))^2*  [cm²/s]
    *   **Parameter n**: Number of Electrons Transferred (integer)
    *   **Parameter A**: Geometric Area (`cm²`)
    *   **Parameter C**: Bulk Concentration (`mol/cm³`)
    *   *F is Faraday's Constant (96,485 C/mol).*

---

## 📁 File Structure

The application footprint is intentionally kept small and easy to navigate:

```
ElectrodeLab/
├── electrochem-app/              ← Unbundled source code folder
│   ├── index.html                ← Structural HTML
│   ├── css/main.css              ← UI Styling
│   └── js/
│       ├── app.js                ← Main UI logic and application wiring
│       ├── calculations.js       ← Pure math engine for electrochem properties
│       ├── config.js             ← Analysis definitions, axes, sample data
│       ├── store.js              ← Redux-style state management
│       └── eis-lab.js            ← Dedicated Nyquist curve plotting
│
└── ElectroChemLab_Distributable.html  ← The all-in-one compiled application (HTML+CSS+JS bundled)
```

**Note:** For actual deployment or simple sharing, you only need to send someone the `ElectroChemLab_Distributable.html` file!

---
*Built via Vanilla JS & ES Modules. Requires no internet connection to run once downloaded (libraries are embedded or cached via standard CDNs if available).*
