/* ==========================================================================
   TQC - MathType Visual Equation Editor & KaTeX Renderer
   Supports Mathematics, Physics (Vectors/Units/Formulas), and Chemistry (mhchem)
   Uses $...$ for inline equations and $$...$$ for display (centered) equations.
   ========================================================================== */

(function (global) {
  'use strict';

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* Safe KaTeX rendering of a single LaTeX expression */
  function renderLatex(latex, displayMode = false) {
    const clean = String(latex ?? '').trim();
    if (!clean) return '';
    if (global.katex && typeof global.katex.renderToString === 'function') {
      try {
        return global.katex.renderToString(clean, {
          displayMode,
          throwOnError: false,
          strict: false,
          trust: false
        });
      } catch (e) {
        return `<code>${escHtml(clean)}</code>`;
      }
    }
    // Graceful offline fallback if KaTeX CDN couldn't load
    return `<span class="math-fallback">${displayMode ? '$$' : '$'}${escHtml(clean)}${displayMode ? '$$' : '$'}</span>`;
  }

  /* Escape plain text FIRST, then render $$...$$ and $...$ math safely */
  function renderRichMath(rawText) {
    const src = String(rawText ?? '');
    if (!src) return '';
    if (!src.includes('$')) return escHtml(src);

    // Temporarily protect escaped dollars (\$)
    const PLACEHOLDER = '\u0000ESCDOLLAR\u0000';
    let s = src.replace(/\\\$/g, PLACEHOLDER);

    // Collect math tokens before escaping HTML so <, >, &, \ inside LaTeX stay exact
    const tokens = [];
    const pushToken = (latex, displayMode) => {
      const idx = tokens.length;
      tokens.push({ latex, displayMode });
      return `\u0000MATH${idx}\u0000`;
    };

    // Display math: $$ ... $$ (can span multiple lines)
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => pushToken(expr, true));

    // Inline math: $ ... $ (no leading/trailing whitespace, single line)
    s = s.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (_, expr) => pushToken(expr, false));

    // Escape remaining plain text (prevents XSS)
    s = escHtml(s);

    // Restore literal $
    s = s.replace(new RegExp(PLACEHOLDER, 'g'), '$');

    // Restore rendered KaTeX HTML
    s = s.replace(/\u0000MATH(\d+)\u0000/g, (_, idxStr) => {
      const tok = tokens[Number(idxStr)];
      if (!tok) return '';
      const rendered = renderLatex(tok.latex, tok.displayMode);
      return tok.displayMode
        ? `<span class="tqc-math-display">${rendered}</span>`
        : `<span class="tqc-math-inline">${rendered}</span>`;
    });

    return s;
  }

  /* ---------- Symbol & Template Palettes ---------- */
  const PALETTES = {
    math: [
      {
        title: 'រចនាសម្ព័ន្ធមូលដ្ឋាន (Fractions, Powers, Roots)',
        items: [
          { label: 'a/b', preview: '\\frac{a}{b}', insert: '\\frac{a}{b}' },
          { label: 'x²', preview: 'x^{2}', insert: 'x^{2}' },
          { label: 'xⁿ', preview: 'x^{n}', insert: 'x^{n}' },
          { label: 'xₙ', preview: 'x_{n}', insert: 'x_{n}' },
          { label: 'xₐᵇ', preview: 'x_{a}^{b}', insert: 'x_{a}^{b}' },
          { label: '√x', preview: '\\sqrt{x}', insert: '\\sqrt{x}' },
          { label: 'ⁿ√x', preview: '\\sqrt[n]{x}', insert: '\\sqrt[n]{x}' },
          { label: '|x|', preview: '|x|', insert: '\\left|x\\right|' },
          { label: '(a/b)', preview: '\\left(\\frac{a}{b}\\right)', insert: '\\left(\\frac{a}{b}\\right)' },
          { label: 'Δ=b²-4ac', preview: '\\Delta=b^{2}-4ac', insert: '\\Delta = b^{2} - 4ac', wide: true },
          { label: 'រូបមន្តដឺក្រេ២', preview: 'x=\\frac{-b\\pm\\sqrt{\\Delta}}{2a}', insert: 'x = \\frac{-b \\pm \\sqrt{b^{2}-4ac}}{2a}', wide: true },
          { label: 'ប្រព័ន្ធសមីការ', preview: '\\begin{cases}x+y=5\\\\x-y=1\\end{cases}', insert: '\\begin{cases} x + y = 5 \\\\ x - y = 1 \\end{cases}', wide: true }
        ]
      },
      {
        title: 'វិភាគ អាំងតេក្រាល លីមីត និងម៉ាទ្រីស (Calculus & Algebra)',
        items: [
          { label: '∫', preview: '\\int f(x)\\,dx', insert: '\\int f(x)\\,dx' },
          { label: '∫ₐᵇ', preview: '\\int_{a}^{b} f(x)\\,dx', insert: '\\int_{a}^{b} f(x)\\,dx' },
          { label: 'lim', preview: '\\lim_{x\\to 0}', insert: '\\lim_{x \\to 0} ' },
          { label: '∑', preview: '\\sum_{i=1}^{n}', insert: '\\sum_{i=1}^{n} ' },
          { label: '∏', preview: '\\prod_{i=1}^{n}', insert: '\\prod_{i=1}^{n} ' },
          { label: 'd/dx', preview: '\\frac{d}{dx}', insert: '\\frac{d}{dx}' },
          { label: "f'(x)", preview: "f'(x)", insert: "f'(x)" },
          { label: 'log', preview: '\\log_{a}(x)', insert: '\\log_{a}(x)' },
          { label: 'ln', preview: '\\ln(x)', insert: '\\ln(x)' },
          { label: 'sin/cos', preview: '\\sin\\theta', insert: '\\sin\\theta' },
          { label: 'ម៉ាទ្រីស 2×2', preview: '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', insert: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
          { label: 'ម៉ាទ្រីស 3×3', preview: '\\begin{pmatrix}1&0&0\\\\0&1&0\\\\0&0&1\\end{pmatrix}', insert: '\\begin{pmatrix} 1 & 0 & 0 \\\\ 0 & 1 & 0 \\\\ 0 & 0 & 1 \\end{pmatrix}' }
        ]
      },
      {
        title: 'សញ្ញាទូទៅ និងអក្សរក្រិក (Symbols & Greek)',
        items: [
          { label: '±', preview: '\\pm', insert: '\\pm ' },
          { label: '×', preview: '\\times', insert: '\\times ' },
          { label: '÷', preview: '\\div', insert: '\\div ' },
          { label: '·', preview: '\\cdot', insert: '\\cdot ' },
          { label: '≠', preview: '\\neq', insert: '\\neq ' },
          { label: '≈', preview: '\\approx', insert: '\\approx ' },
          { label: '≤', preview: '\\leq', insert: '\\leq ' },
          { label: '≥', preview: '\\geq', insert: '\\geq ' },
          { label: '∞', preview: '\\infty', insert: '\\infty' },
          { label: '∈', preview: '\\in', insert: '\\in ' },
          { label: '∉', preview: '\\notin', insert: '\\notin ' },
          { label: '⊂', preview: '\\subset', insert: '\\subset ' },
          { label: '∪', preview: '\\cup', insert: '\\cup ' },
          { label: '∩', preview: '\\cap', insert: '\\cap ' },
          { label: '∅', preview: '\\emptyset', insert: '\\emptyset' },
          { label: '⇒', preview: '\\Rightarrow', insert: '\\Rightarrow ' },
          { label: '⇔', preview: '\\Leftrightarrow', insert: '\\Leftrightarrow ' },
          { label: '⊥', preview: '\\perp', insert: '\\perp ' },
          { label: '∥', preview: '\\parallel', insert: '\\parallel ' },
          { label: '∠', preview: '\\angle', insert: '\\angle ' },
          { label: '△', preview: '\\triangle', insert: '\\triangle ' },
          { label: '°', preview: '^{\\circ}', insert: '^{\\circ}' },
          { label: 'π', preview: '\\pi', insert: '\\pi' },
          { label: 'α', preview: '\\alpha', insert: '\\alpha' },
          { label: 'β', preview: '\\beta', insert: '\\beta' },
          { label: 'γ', preview: '\\gamma', insert: '\\gamma' },
          { label: 'θ', preview: '\\theta', insert: '\\theta' },
          { label: 'λ', preview: '\\lambda', insert: '\\lambda' },
          { label: 'Δ', preview: '\\Delta', insert: '\\Delta' },
          { label: 'σ', preview: '\\sigma', insert: '\\sigma' },
          { label: 'ω', preview: '\\omega', insert: '\\omega' },
          { label: 'Ω', preview: '\\Omega', insert: '\\Omega' }
        ]
      }
    ],
    physics: [
      {
        title: 'វ៉ិចទ័រ និងរូបមន្តមេកានិច (Vectors & Mechanics)',
        items: [
          { label: 'F⃗', preview: '\\vec{F}', insert: '\\vec{F}' },
          { label: 'v⃗', preview: '\\vec{v}', insert: '\\vec{v}' },
          { label: 'a⃗', preview: '\\vec{a}', insert: '\\vec{a}' },
          { label: 'E⃗', preview: '\\vec{E}', insert: '\\vec{E}' },
          { label: 'AB⃗', preview: '\\overrightarrow{AB}', insert: '\\overrightarrow{AB}' },
          { label: 'v = s/t', preview: 'v = \\frac{s}{t}', insert: 'v = \\frac{s}{t}' },
          { label: 'a = Δv/Δt', preview: 'a = \\frac{\\Delta v}{\\Delta t}', insert: 'a = \\frac{\\Delta v}{\\Delta t}' },
          { label: 'F = ma', preview: 'F = m \\cdot a', insert: 'F = m \\cdot a' },
          { label: 'P = mg', preview: 'P = m \\cdot g', insert: 'P = m \\cdot g' },
          { label: 'W = Fs cosθ', preview: 'W = F \\cdot s \\cdot \\cos\\theta', insert: 'W = F \\cdot s \\cdot \\cos\\theta' },
          { label: 'Ek', preview: 'E_k = \\frac{1}{2}mv^{2}', insert: 'E_k = \\frac{1}{2}mv^{2}' },
          { label: 'Ep', preview: 'E_p = mgh', insert: 'E_p = mgh' },
          { label: 'ρ = m/V', preview: '\\rho = \\frac{m}{V}', insert: '\\rho = \\frac{m}{V}' },
          { label: 'P = F/S', preview: 'P = \\frac{F}{S}', insert: 'P = \\frac{F}{S}' }
        ]
      },
      {
        title: 'អគ្គិសនី រលក និងពន្លឺ (Electricity, Waves & Optics)',
        items: [
          { label: 'ច្បាប់អូម', preview: 'I = \\frac{U}{R}', insert: 'I = \\frac{U}{R}' },
          { label: 'អានុភាព', preview: 'P = U \\cdot I', insert: 'P = U \\cdot I' },
          { label: 'ថាមពល', preview: 'E = P \\cdot t', insert: 'E = P \\cdot t' },
          { label: 'R ស៊េរី', preview: 'R = R_1 + R_2', insert: 'R = R_1 + R_2' },
          { label: 'R ស្រប', preview: '\\frac{1}{R}=\\frac{1}{R_1}+\\frac{1}{R_2}', insert: '\\frac{1}{R} = \\frac{1}{R_1} + \\frac{1}{R_2}', wide: true },
          { label: 'v = λf', preview: 'v = \\lambda \\cdot f', insert: 'v = \\lambda \\cdot f' },
          { label: 'T = 1/f', preview: 'T = \\frac{1}{f}', insert: 'T = \\frac{1}{f}' },
          { label: '1/f = 1/d+1/d\'', preview: '\\frac{1}{f}=\\frac{1}{d}+\\frac{1}{d\'}', insert: "\\frac{1}{f} = \\frac{1}{d} + \\frac{1}{d'}", wide: true },
          { label: 'c = 3×10⁸', preview: '3 \\times 10^{8}\\text{ m/s}', insert: '3 \\times 10^{8}\\text{ m/s}', wide: true },
          { label: 'g = 9.8', preview: 'g = 9.8\\text{ m/s}^{2}', insert: 'g = 9.8\\text{ m/s}^{2}', wide: true }
        ]
      },
      {
        title: 'ខ្នាតស្តង់ដារ SI (Units)',
        items: [
          { label: 'm/s', preview: '\\text{m/s}', insert: '\\text{ m/s}' },
          { label: 'm/s²', preview: '\\text{m/s}^{2}', insert: '\\text{ m/s}^{2}' },
          { label: 'km/h', preview: '\\text{km/h}', insert: '\\text{ km/h}' },
          { label: 'N', preview: '\\text{N}', insert: '\\text{ N}' },
          { label: 'J', preview: '\\text{J}', insert: '\\text{ J}' },
          { label: 'W', preview: '\\text{W}', insert: '\\text{ W}' },
          { label: 'Pa', preview: '\\text{Pa}', insert: '\\text{ Pa}' },
          { label: 'Ω', preview: '\\Omega', insert: '\\,\\Omega' },
          { label: 'V', preview: '\\text{V}', insert: '\\text{ V}' },
          { label: 'A', preview: '\\text{A}', insert: '\\text{ A}' },
          { label: 'kWh', preview: '\\text{kWh}', insert: '\\text{ kWh}' },
          { label: '°C', preview: '^{\\circ}\\text{C}', insert: '^{\\circ}\\text{C}' },
          { label: 'Hz', preview: '\\text{Hz}', insert: '\\text{ Hz}' },
          { label: 'kg/m³', preview: '\\text{kg/m}^{3}', insert: '\\text{ kg/m}^{3}' }
        ]
      }
    ],
    chemistry: [
      {
        title: 'គំរូសមីការ និងព្រួញប្រតិកម្ម (Chemistry Reactions)',
        items: [
          { label: '\\ce{...}', preview: '\\ce{H2O}', insert: '\\ce{}' },
          { label: '→', preview: '\\ce{A -> B}', insert: ' -> ' },
          { label: '⇌', preview: '\\ce{A <=> B}', insert: ' <=> ' },
          { label: 'កម្តៅ (Δ)', preview: '\\ce{A ->[\\Delta] B}', insert: ' ->[\\Delta] ' },
          { label: 'ឧស្ម័ន ↑', preview: '\\ce{CO2 ^}', insert: ' ^' },
          { label: 'កករ ↓', preview: '\\ce{AgCl v}', insert: ' v' },
          { label: 'ដុត H₂', preview: '\\ce{2H2 + O2 -> 2H2O}', insert: '\\ce{2H2 + O2 -> 2H2O}', wide: true },
          { label: 'ដុត CaCO₃', preview: '\\ce{CaCO3 ->[\\Delta] CaO + CO2 ^}', insert: '\\ce{CaCO3 ->[\\Delta] CaO + CO2 ^}', wide: true },
          { label: 'អាស៊ីត+បាស', preview: '\\ce{HCl + NaOH -> NaCl + H2O}', insert: '\\ce{HCl + NaOH -> NaCl + H2O}', wide: true },
          { label: 'Zn + អាស៊ីត', preview: '\\ce{Zn + H2SO4 -> ZnSO4 + H2 ^}', insert: '\\ce{Zn + H2SO4 -> ZnSO4 + H2 ^}', wide: true }
        ]
      },
      {
        title: 'រូបមន្តសារធាតុ និងអ៊ីយ៉ុង (Formulas & Ions)',
        items: [
          { label: 'H₂O', preview: '\\ce{H2O}', insert: '\\ce{H2O}' },
          { label: 'O₂', preview: '\\ce{O2}', insert: '\\ce{O2}' },
          { label: 'H₂', preview: '\\ce{H2}', insert: '\\ce{H2}' },
          { label: 'CO₂', preview: '\\ce{CO2}', insert: '\\ce{CO2}' },
          { label: 'H₂SO₄', preview: '\\ce{H2SO4}', insert: '\\ce{H2SO4}' },
          { label: 'HCl', preview: '\\ce{HCl}', insert: '\\ce{HCl}' },
          { label: 'NaOH', preview: '\\ce{NaOH}', insert: '\\ce{NaOH}' },
          { label: 'NaCl', preview: '\\ce{NaCl}', insert: '\\ce{NaCl}' },
          { label: 'CaCO₃', preview: '\\ce{CaCO3}', insert: '\\ce{CaCO3}' },
          { label: 'NH₃', preview: '\\ce{NH3}', insert: '\\ce{NH3}' },
          { label: 'CH₄', preview: '\\ce{CH4}', insert: '\\ce{CH4}' },
          { label: 'H⁺', preview: '\\ce{H+}', insert: '\\ce{H+}' },
          { label: 'OH⁻', preview: '\\ce{OH-}', insert: '\\ce{OH-}' },
          { label: 'SO₄²⁻', preview: '\\ce{SO4^{2-}}', insert: '\\ce{SO4^{2-}}' },
          { label: 'Fe²⁺', preview: '\\ce{Fe^{2+}}', insert: '\\ce{Fe^{2+}}' },
          { label: 'Fe³⁺', preview: '\\ce{Fe^{3+}}', insert: '\\ce{Fe^{3+}}' },
          { label: 'អ៊ីសូតូប', preview: '\\ce{^{235}_{92}U}', insert: '\\ce{^{235}_{92}U}' }
        ]
      },
      {
        title: 'រូបមន្តគណនាម៉ូល និងកំហាប់ (Stoichiometry)',
        items: [
          { label: 'n = m/M', preview: 'n = \\frac{m}{M}', insert: 'n = \\frac{m}{M}' },
          { label: 'CM = n/V', preview: 'C_M = \\frac{n}{V}', insert: 'C_M = \\frac{n}{V}' },
          { label: 'C% = mct/mdd', preview: 'C\\% = \\frac{m_{ct}}{m_{dd}} \\times 100\\%', insert: 'C\\% = \\frac{m_{ct}}{m_{dd}} \\times 100\\%' },
          { label: 'n = V/Vm', preview: 'n = \\frac{V}{V_m}', insert: 'n = \\frac{V}{V_m}' },
          { label: 'pH', preview: '\\text{pH} = -\\log[\\ce{H+}]', insert: '\\text{pH} = -\\log[\\ce{H+}]' },
          { label: 'g/mol', preview: '\\text{g/mol}', insert: '\\text{ g/mol}' },
          { label: 'mol/L', preview: '\\text{mol/L}', insert: '\\text{ mol/L}' }
        ]
      }
    ]
  };

  /* Helper: insert text at current cursor position in an input/textarea */
  function insertAtCursor(el, snippet) {
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const before = el.value.slice(0, start);
    const after = el.value.slice(end);
    el.value = before + snippet + after;
    const newPos = start + snippet.length;
    el.focus();
    // Place cursor neatly inside \ce{} if empty
    if (snippet === '\\ce{}') {
      el.setSelectionRange(start + 4, start + 4);
    } else {
      el.setSelectionRange(newPos, newPos);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ---------- Interactive MathType Equation Modal ---------- */
  function openEditor({ targetInput = null, initialTab = 'math', onInsert = null } = {}) {
    // Create overlay element dedicated so it can stack cleanly over the Question Editor modal!
    const existing = document.getElementById('mt-overlay');
    if (existing) existing.remove();

    let activeTab = initialTab;
    const overlay = document.createElement('div');
    overlay.id = 'mt-overlay';
    overlay.className = 'mt-overlay';
    overlay.innerHTML = `
      <div class="mt-dialog" role="dialog" aria-modal="true" aria-label="MathType Editor">
        <div class="mt-header">
          <div class="flex items-center gap-2">
            <span class="mt-logo-badge">∑</span>
            <div>
              <strong>MathType — កម្មវិធីសរសេររូបមន្ត</strong>
              <div class="text-muted" style="font-size:0.76rem">គណិតវិទ្យា • រូបវិទ្យា • គីមីវិទ្យា</div>
            </div>
          </div>
          <button type="button" class="icon-btn" id="mt-close-btn" aria-label="បិទ">✕</button>
        </div>

        <div class="mt-tabs">
          <button type="button" class="mt-tab ${activeTab === 'math' ? 'active' : ''}" data-mt-tab="math">គណិតវិទ្យា</button>
          <button type="button" class="mt-tab ${activeTab === 'physics' ? 'active' : ''}" data-mt-tab="physics">រូបវិទ្យា</button>
          <button type="button" class="mt-tab ${activeTab === 'chemistry' ? 'active' : ''}" data-mt-tab="chemistry">គីមីវិទ្យា</button>
        </div>

        <div class="mt-body">
          <div id="mt-palettes" class="mt-palettes"></div>
        </div>

        <div class="mt-composer">
          <div class="form-group m-0 mb-2">
            <div class="flex items-center justify-between gap-2 mb-1 flex-wrap">
              <label for="mt-latex-input" class="m-0">កូដរូបមន្ត (LaTeX / MathType)</label>
              <div class="flex gap-2">
                <label class="checkbox-label" style="font-size:0.8rem">
                  <input type="radio" name="mt-wrap" value="inline" checked />
                  <span>ក្នុងបន្ទាត់ (<code>$...$</code>)</span>
                </label>
                <label class="checkbox-label" style="font-size:0.8rem">
                  <input type="radio" name="mt-wrap" value="display" />
                  <span>ចំកណ្តាលបន្ទាត់ថ្មី (<code>$$...$$</code>)</span>
                </label>
              </div>
            </div>
            <textarea id="mt-latex-input" rows="2" class="mt-latex-input" placeholder="ចុចប៊ូតុងខាងលើ ឬវាយរូបមន្ត ឧ. \\frac{-b \\pm \\sqrt{\\Delta}}{2a} ឬ \\ce{2H2 + O2 -> 2H2O}"></textarea>
          </div>

          <div class="mt-preview-box">
            <div class="mt-preview-label">មើលលទ្ធផលជាក់ស្តែង (Live Preview)</div>
            <div id="mt-preview" class="mt-preview-content">
              <span class="text-muted" style="font-size:0.85rem">លទ្ធផលរូបមន្តនឹងបង្ហាញនៅទីនេះ...</span>
            </div>
          </div>
        </div>

        <div class="mt-footer">
          <button type="button" class="btn btn-outline btn-sm" id="mt-clear-btn">សម្អាត</button>
          <div class="flex gap-2">
            <button type="button" class="btn btn-outline" id="mt-cancel-btn">បោះបង់</button>
            <button type="button" class="btn btn-primary" id="mt-insert-btn">បញ្ចូលរូបមន្ត</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const latexInp = overlay.querySelector('#mt-latex-input');
    const previewEl = overlay.querySelector('#mt-preview');
    const palettesEl = overlay.querySelector('#mt-palettes');

    const updatePreview = () => {
      const val = latexInp.value.trim();
      const wrapMode = overlay.querySelector('input[name="mt-wrap"]:checked')?.value || 'inline';
      if (!val) {
        previewEl.innerHTML = `<span class="text-muted" style="font-size:0.85rem">លទ្ធផលរូបមន្តនឹងបង្ហាញនៅទីនេះ...</span>`;
        return;
      }
      previewEl.innerHTML = renderLatex(val, wrapMode === 'display');
    };

    const drawPalettes = () => {
      const groups = PALETTES[activeTab] || PALETTES.math;
      palettesEl.innerHTML = groups.map((g) => `
        <div class="mt-group">
          <div class="mt-group-title">${escHtml(g.title)}</div>
          <div class="mt-btn-grid">
            ${g.items.map((it) => `
              <button type="button" class="mt-sym-btn ${it.wide ? 'wide' : ''}" data-insert="${escHtml(it.insert)}" title="${escHtml(it.label)}">
                <span class="mt-sym-render">${renderLatex(it.preview, false)}</span>
                <span class="mt-sym-cap">${escHtml(it.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>
      `).join('');

      palettesEl.querySelectorAll('.mt-sym-btn').forEach((btn) => {
        btn.onclick = () => {
          insertAtCursor(latexInp, btn.dataset.insert);
          updatePreview();
        };
      });
    };

    const close = () => overlay.remove();

    drawPalettes();
    latexInp.focus();
    latexInp.oninput = updatePreview;
    overlay.querySelectorAll('input[name="mt-wrap"]').forEach((r) => (r.onchange = updatePreview));

    overlay.querySelectorAll('.mt-tab').forEach((t) => {
      t.onclick = () => {
        activeTab = t.dataset.mtTab;
        overlay.querySelectorAll('.mt-tab').forEach((x) => x.classList.toggle('active', x === t));
        drawPalettes();
      };
    });

    overlay.querySelector('#mt-clear-btn').onclick = () => { latexInp.value = ''; updatePreview(); latexInp.focus(); };
    overlay.querySelector('#mt-close-btn').onclick = close;
    overlay.querySelector('#mt-cancel-btn').onclick = close;
    overlay.onclick = (e) => { if (e.target === overlay) close(); };

    overlay.querySelector('#mt-insert-btn').onclick = () => {
      const raw = latexInp.value.trim();
      if (!raw) { close(); return; }
      const wrapMode = overlay.querySelector('input[name="mt-wrap"]:checked')?.value || 'inline';
      const formatted = wrapMode === 'display' ? `\n$$${raw}$$\n` : `$${raw}$`;
      if (typeof onInsert === 'function') {
        onInsert(formatted, raw);
      } else if (targetInput) {
        insertAtCursor(targetInput, formatted);
      }
      close();
    };
  }

  global.TQCMath = {
    renderLatex,
    renderRichMath,
    openEditor,
    insertAtCursor
  };
})(window);
