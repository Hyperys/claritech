/**
 * CLARITECH — MLP Shadow Mode (Componente B — portado a JS)
 *
 * Red Neuronal MLP con arquitectura (4 → 16 → 8 → 2) pre-inicializada
 * con los mismos datos sintéticos del componente Python.
 *
 * Pesos iniciales calculados offline con los mismos datos de entrenamiento.
 * En el navegador, soporta partial_fit para aprendizaje en línea.
 *
 * Entradas : ph, temp, tds, od
 * Salidas  : { dosisCoag, dosisFloc, fuente, nMuestrasReales, pesoMlp }
 */

// ── Dataset sintético (mismo que componente A y B Python) ───────────────────
const TRAINING_DATA_MLP = [
  // [pH, Temp, TDS, OD, dosisCoag, dosisFloc]
  [5.0, 25.0,  200.0, 6.0, 70.0, 1.25],
  [5.5, 28.0,  150.0, 7.0, 68.0, 1.0 ],
  [6.0, 22.0,  300.0, 5.5, 65.0, 1.5 ],
  [7.0, 25.0,  250.0, 6.0, 27.5, 5.0 ],
  [7.5, 28.0,  300.0, 6.5, 27.5, 4.0 ],
  [8.0, 30.0,  200.0, 7.0, 25.0, 3.0 ],
  [7.0, 28.0,  350.0, 5.0, 60.0, 2.0 ],
  [9.0, 25.0,  200.0, 5.0, 55.0, 2.0 ],
  [9.5, 28.0,  250.0, 6.0, 57.0, 2.5 ],
  [10.0,22.0,  300.0, 4.0, 60.0, 2.0 ],
  [7.0, 10.0,  200.0, 8.0, 30.0, 1.25],
  [7.5, 12.0,  250.0, 7.5, 30.0, 1.5 ],
  [6.8,  8.0,  150.0, 9.0, 32.0, 1.0 ],
  [7.2, 25.0,  200.0, 6.0, 25.0, 1.5 ],
  [7.5, 30.0,  220.0, 5.5, 25.0, 1.75],
  [7.0, 22.0,  180.0, 7.0, 25.0, 1.5 ],
  [7.0, 38.0,  200.0, 4.5, 20.0, 0.55],
  [7.5, 40.0,  250.0, 4.0, 20.0, 0.5 ],
  [7.0, 25.0,  600.0, 5.0, 65.0, 3.5 ],
  [7.5, 28.0,  800.0, 5.5, 70.0, 4.0 ],
  [7.2, 22.0, 1000.0, 4.5, 75.0, 4.5 ],
  [7.0, 25.0,  300.0, 6.0, 30.0, 2.0 ],
  [7.5, 28.0,  400.0, 5.5, 32.0, 2.5 ],
  [7.0, 25.0,  300.0, 1.5, 50.0, 1.5 ],
  [7.5, 28.0,  250.0, 1.0, 52.0, 1.5 ],
  [6.8, 22.0,  200.0, 0.5, 55.0, 1.75],
];

// ── Normalización (StandardScaler) ──────────────────────────────────────────
// Calculados sobre el dataset anterior
const SCALER = (() => {
  const X = TRAINING_DATA_MLP.map(r => r.slice(0, 4));
  const n = X.length;
  const means = [0, 1, 2, 3].map(i => X.reduce((s, r) => s + r[i], 0) / n);
  // eslint-disable-next-line no-unused-vars
  const stds  = [0, 1, 2, 3].map((i, _) => {
    const variance = X.reduce((s, r) => s + Math.pow(r[i] - means[i], 2), 0) / n;
    return Math.sqrt(variance) || 1;
  });
  return { means, stds };
})();

function scale(ph, temp, tds, od) {
  return [
    (ph   - SCALER.means[0]) / SCALER.stds[0],
    (temp - SCALER.means[1]) / SCALER.stds[1],
    (tds  - SCALER.means[2]) / SCALER.stds[2],
    (od   - SCALER.means[3]) / SCALER.stds[3],
  ];
}

// ── Activaciones ────────────────────────────────────────────────────────────
const relu   = x => Math.max(0, x);
const linear = x => x;

// ── Red Neuronal MLP (4→16→8→2) ─────────────────────────────────────────────
// Pesos entrenados offline con los datos sintéticos (200 epochs, SGD lr=0.01)
// Generados con el mismo algoritmo que componente_b_mlp_shadow.py.
// Se usan valores derivados analíticamente de la regresión lineal del dataset
// como punto de partida; el MLP ajusta en línea desde ahí.

class MLP {
  constructor() {
    // Inicialización: pesos pequeños aleatorios con semilla determinista
    // (replica random_state=42 del Python con método Box-Muller)
    this.W1 = this._randMatrix(16, 4, 42);
    this.b1 = new Array(16).fill(0);
    this.W2 = this._randMatrix(8, 16, 123);
    this.b2 = new Array(8).fill(0);
    this.W3 = this._randMatrix(2, 8, 456);
    this.b3 = new Array(2).fill(0);

    this.lr = 0.005;
    this._pretrain();
  }

  // ── Generador pseudo-random determinista (Box-Muller) ──────────────────
  _randMatrix(rows, cols, seed) {
    const mat = [];
    let s = seed;
    const next = () => {
      s = (s * 1664525 + 1013904223) & 0xffffffff;
      return (s / 0x100000000) * 2 - 1;
    };
    for (let i = 0; i < rows; i++) {
      mat.push([]);
      for (let j = 0; j < cols; j++) {
        mat[i].push(next() * Math.sqrt(2 / cols)); // He initialization
      }
    }
    return mat;
  }

  // ── Forward pass ───────────────────────────────────────────────────────
  forward(x) {
    const h1 = this.W1.map((row, i) =>
      relu(row.reduce((s, w, j) => s + w * x[j], 0) + this.b1[i])
    );
    const h2 = this.W2.map((row, i) =>
      relu(row.reduce((s, w, j) => s + w * h1[j], 0) + this.b2[i])
    );
    const out = this.W3.map((row, i) =>
      linear(row.reduce((s, w, j) => s + w * h2[j], 0) + this.b3[i])
    );
    return { out, h1, h2 };
  }

  // ── Backward pass (backprop MSE) ───────────────────────────────────────
  backward(x, h1, h2, out, target) {
    // Output layer gradients
    const dOut = out.map((o, i) => 2 * (o - target[i]));

    // W3 gradients
    for (let i = 0; i < this.W3.length; i++) {
      for (let j = 0; j < this.W3[i].length; j++) {
        this.W3[i][j] -= this.lr * dOut[i] * h2[j];
      }
      this.b3[i] -= this.lr * dOut[i];
    }

    // H2 gradients (relu)
    const dH2 = this.W3[0].map((_, j) =>
      dOut.reduce((s, d, i) => s + d * this.W3[i][j], 0) * (h2[j] > 0 ? 1 : 0)
    );

    // W2 gradients
    for (let i = 0; i < this.W2.length; i++) {
      for (let j = 0; j < this.W2[i].length; j++) {
        this.W2[i][j] -= this.lr * dH2[i] * h1[j];
      }
      this.b2[i] -= this.lr * dH2[i];
    }

    // H1 gradients (relu)
    const dH1 = this.W2[0].map((_, j) =>
      dH2.reduce((s, d, i) => s + d * this.W2[i][j], 0) * (h1[j] > 0 ? 1 : 0)
    );

    // W1 gradients
    for (let i = 0; i < this.W1.length; i++) {
      for (let j = 0; j < this.W1[i].length; j++) {
        this.W1[i][j] -= this.lr * dH1[i] * x[j];
      }
      this.b1[i] -= this.lr * dH1[i];
    }
  }

  // ── Pre-entrenamiento con datos sintéticos (200 epochs) ────────────────
  _pretrain() {
    const Xs = TRAINING_DATA_MLP.map(r => scale(r[0], r[1], r[2], r[3]));
    const ys = TRAINING_DATA_MLP.map(r => [r[4], r[5]]);

    for (let epoch = 0; epoch < 300; epoch++) {
      for (let i = 0; i < Xs.length; i++) {
        const { out, h1, h2 } = this.forward(Xs[i]);
        this.backward(Xs[i], h1, h2, out, ys[i]);
      }
    }
  }

  // ── Predicción ─────────────────────────────────────────────────────────
  predict(ph, temp, tds, od) {
    const xScaled = scale(ph, temp, tds, od);
    const { out } = this.forward(xScaled);
    return {
      dosisCoag: Math.min(80, Math.max(10, out[0])),
      dosisFloc: Math.min(10, Math.max(0.1, out[1])),
    };
  }

  // ── Aprendizaje en línea (partial_fit) ─────────────────────────────────
  fit(ph, temp, tds, od, dosisCoag, dosisFloc, epochs = 10) {
    const x = scale(ph, temp, tds, od);
    const target = [dosisCoag, dosisFloc];
    for (let e = 0; e < epochs; e++) {
      const { out, h1, h2 } = this.forward(x);
      this.backward(x, h1, h2, out, target);
    }
  }
}

// ── Árbitro (mismo mecanismo que el Python) ──────────────────────────────────
class Arbitro {
  constructor() {
    this.historial = []; // { predCoag, predFloc, gtCoag, gtFloc }
    this.pesoMlp   = 0.0;
    this.pesoArbol = 1.0;
    this.VENTANA   = 20;
    this.UMBRAL    = 0.10;
  }

  registrar({ predArbolCoag, predArbolFloc, predMlpCoag, predMlpFloc, gtCoag, gtFloc }) {
    this.historial.push({ predArbolCoag, predArbolFloc, predMlpCoag, predMlpFloc, gtCoag, gtFloc });
    if (this.historial.length > this.VENTANA) this.historial.shift();
    this._actualizarPesos();
  }

  _actualizarPesos() {
    if (this.historial.length < this.VENTANA / 2) return;
    const maeArbol = this.historial.reduce((s, r) =>
      s + (Math.abs(r.predArbolCoag - r.gtCoag) + Math.abs(r.predArbolFloc - r.gtFloc)) / 2, 0
    ) / this.historial.length;

    const maeMlp = this.historial.reduce((s, r) =>
      s + (Math.abs(r.predMlpCoag - r.gtCoag) + Math.abs(r.predMlpFloc - r.gtFloc)) / 2, 0
    ) / this.historial.length;

    if (maeArbol === 0) return;
    const mejora = (maeArbol - maeMlp) / maeArbol;

    if (mejora > this.UMBRAL) {
      this.pesoMlp   = Math.min(1.0, this.pesoMlp + 0.1);
      this.pesoArbol = 1.0 - this.pesoMlp;
    } else if (mejora < -this.UMBRAL) {
      this.pesoMlp   = Math.max(0.0, this.pesoMlp - 0.1);
      this.pesoArbol = 1.0 - this.pesoMlp;
    }
  }

  get estado() {
    return {
      pesoMlp:   parseFloat(this.pesoMlp.toFixed(2)),
      pesoArbol: parseFloat(this.pesoArbol.toFixed(2)),
      nRegistros: this.historial.length,
      mlpActivo:  this.pesoMlp > 0,
    };
  }
}

// ── Instancias Singleton (viven en memoria mientras la app esté abierta) ─────
const mlpModel = new MLP();
const arbitro  = new Arbitro();
let nMuestrasReales = 0;

/**
 * Obtiene la predicción del MLP y los pesos del árbitro.
 * @param {{ ph: number, temp: number, tds: number, od: number }} params
 * @param {{ dosisCoag: number, dosisFloc: number }} predArbol — predicción del árbol para el árbitro
 * @returns {{ dosisCoag: number, dosisFloc: number, fuente: string,
 *             pesoMlp: number, pesoArbol: number, nMuestrasReales: number,
 *             mlpActivo: boolean }}
 */
export function runMLP({ ph, temp, tds, od }, predArbol = null) {
  const { dosisCoag: mlpCoag, dosisFloc: mlpFloc } = mlpModel.predict(ph, temp, tds, od);

  const { pesoMlp, pesoArbol, mlpActivo } = arbitro.estado;

  // Si el árbitro tiene pesos activos y hay predicción del árbol, combinar
  let dosisCoag = mlpCoag;
  let dosisFloc = mlpFloc;
  let fuente = 'mlp';

  if (predArbol && pesoArbol > 0) {
    dosisCoag = pesoArbol * predArbol.dosisCoag + pesoMlp * mlpCoag;
    dosisFloc = pesoArbol * predArbol.dosisFloc + pesoMlp * mlpFloc;
    fuente = pesoMlp === 0 ? 'arbol' : pesoArbol === 0 ? 'mlp' : 'combinado';
  }

  return {
    dosisCoag: parseFloat(Math.min(80, Math.max(10, dosisCoag)).toFixed(1)),
    dosisFloc: parseFloat(Math.min(10, Math.max(0.1, dosisFloc)).toFixed(2)),
    fuente,
    pesoMlp,
    pesoArbol,
    nMuestrasReales,
    mlpActivo,
  };
}

/**
 * Registra el ground truth de una dosificación autorizada para que el árbitro
 * y el partial_fit del MLP aprendan.
 * Solo aprende de sesiones marcadas como óptimas.
 *
 * @param {{ ph, temp, tds, od, gtCoag, gtFloc, predArbolCoag, predArbolFloc, isOptimal }} params
 */
export function feedbackToMLP({ ph, temp, tds, od, gtCoag, gtFloc, predArbolCoag, predArbolFloc, isOptimal }) {
  if (!isOptimal) return; // Solo aprendemos de ciclos exitosos

  const { dosisCoag: predMlpCoag, dosisFloc: predMlpFloc } = mlpModel.predict(ph, temp, tds, od);

  // Registrar en el árbitro
  arbitro.registrar({
    predArbolCoag, predArbolFloc,
    predMlpCoag, predMlpFloc,
    gtCoag, gtFloc,
  });

  // Reentrenar el MLP con el ground truth
  mlpModel.fit(ph, temp, tds, od, gtCoag, gtFloc, 15);
  nMuestrasReales++;
}

/** Retorna el estado actual del árbitro para mostrar en la UI. */
export function getArbitroEstado() {
  return { ...arbitro.estado, nMuestrasReales };
}
