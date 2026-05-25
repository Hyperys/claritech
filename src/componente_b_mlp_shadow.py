"""
Claritech - Componente B: Aprendizaje Continuo (MLP Shadow Mode)
================================================================
Red Neuronal MLP que opera en paralelo al Árbol de Decisión (Componente A).
Se recalibra continuamente con datos reales ingresados por los operadores
(pruebas de jarras) usando Online Learning (partial_fit).

Mecánica Shadow Mode:
  1. Recibe el mismo vector [pH, Temp, TDS, OD] que el árbol.
  2. Produce su propia predicción de dosis (coagulante + floculante).
  3. El Árbitro registra los errores de ambos modelos vs. ground truth real.
  4. Cuando el MLP demuestra ser consistentemente más preciso, el Árbitro
     le otorga mayor peso en la recomendación final combinada.

Entradas  : pH, Temperatura (°C), TDS (mg/L), OD (mg/L)
Salidas   : dosis_coagulante (mg/L), dosis_floculante (mg/L)
GT fuente : pruebas de jarras ingresadas manualmente desde la UI.

Restricciones: 100 % local (Edge), sin APIs externas.
"""

import numpy as np
import joblib
import json
import os
from dataclasses import dataclass, field
from typing import Optional
from datetime import datetime
from collections import deque

from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

# ---------------------------------------------------------------------------
# 1. CONSTANTES
# ---------------------------------------------------------------------------

MODEL_PATH   = "claritech_componente_b.joblib"
BUFFER_PATH  = "claritech_componente_b_buffer.json"

# Mínimo de muestras reales antes de activar partial_fit
MIN_BATCH_REENTRENAMIENTO = 5

# Ventana de evaluación del árbitro (últimas N predicciones vs. GT)
VENTANA_ARBITRO = 20

# Umbral de mejora relativa para que el MLP gane peso principal (10 %)
UMBRAL_MEJORA_RELATIVA = 0.10

# Pesos iniciales: el árbol parte con todo el control
PESO_INICIAL_ARBOL = 1.0
PESO_INICIAL_MLP   = 0.0

# Clamps de seguridad (heredados de la tabla de dosificación)
CLAMP_COAG = (10.0, 80.0)   # mg/L
CLAMP_FLOC = (0.1,  10.0)   # mg/L

# ---------------------------------------------------------------------------
# 2. DATOS TEÓRICOS DE ARRANQUE (mismos que Componente A)
# ---------------------------------------------------------------------------

def _build_training_data() -> tuple[np.ndarray, np.ndarray]:
    """
    Dataset sintético basado en la tabla de dosificación.
    Retorna X: [pH, Temp, TDS, OD], y: [dosis_coag, dosis_floc]
    """
    rows = [
        # [pH,   Temp,  TDS,    OD,   d_coag, d_floc]
        # ── pH ácido ──────────────────────────────────────────
        [5.0,  25.0,  200.0,  6.0,  70.0,  1.25],
        [5.5,  28.0,  150.0,  7.0,  68.0,  1.0 ],
        [6.0,  22.0,  300.0,  5.5,  65.0,  1.5 ],
        # ── pH óptimo ─────────────────────────────────────────
        [7.0,  25.0,  250.0,  6.0,  27.5,  5.0 ],
        [7.5,  28.0,  300.0,  6.5,  27.5,  4.0 ],
        [8.0,  30.0,  200.0,  7.0,  25.0,  3.0 ],
        # ── Dato regional Altamira ─────────────────────────────
        [7.0,  28.0,  350.0,  5.0,  60.0,  2.0 ],
        # ── pH alcalino ───────────────────────────────────────
        [9.0,  25.0,  200.0,  5.0,  55.0,  2.0 ],
        [9.5,  28.0,  250.0,  6.0,  57.0,  2.5 ],
        [10.0, 22.0,  300.0,  4.0,  60.0,  2.0 ],
        # ── Temperatura fría ──────────────────────────────────
        [7.0,  10.0,  200.0,  8.0,  30.0,  1.25],
        [7.5,  12.0,  250.0,  7.5,  30.0,  1.5 ],
        [6.8,  8.0,   150.0,  9.0,  32.0,  1.0 ],
        # ── Temperatura óptima ────────────────────────────────
        [7.2,  25.0,  200.0,  6.0,  25.0,  1.5 ],
        [7.5,  30.0,  220.0,  5.5,  25.0,  1.75],
        [7.0,  22.0,  180.0,  7.0,  25.0,  1.5 ],
        # ── Temperatura alta ──────────────────────────────────
        [7.0,  38.0,  200.0,  4.5,  20.0,  0.55],
        [7.5,  40.0,  250.0,  4.0,  20.0,  0.5 ],
        # ── TDS alto ──────────────────────────────────────────
        [7.0,  25.0,  600.0,  5.0,  65.0,  3.5 ],
        [7.5,  28.0,  800.0,  5.5,  70.0,  4.0 ],
        [7.2,  22.0,  1000.0, 4.5,  75.0,  4.5 ],
        # ── TDS medio ─────────────────────────────────────────
        [7.0,  25.0,  300.0,  6.0,  30.0,  2.0 ],
        [7.5,  28.0,  400.0,  5.5,  32.0,  2.5 ],
        # ── OD bajo ───────────────────────────────────────────
        [7.0,  25.0,  300.0,  1.5,  50.0,  1.5 ],
        [7.5,  28.0,  250.0,  1.0,  52.0,  1.5 ],
        [6.8,  22.0,  200.0,  0.5,  55.0,  1.75],
    ]
    arr = np.array(rows, dtype=float)
    return arr[:, :4], arr[:, 4:]


# ---------------------------------------------------------------------------
# 3. ÁRBITRO — gestiona la transición de pesos Árbol ↔ MLP
# ---------------------------------------------------------------------------

@dataclass
class RegistroPrediccion:
    """Una entrada en el historial del árbitro."""
    ph: float
    temp: float
    tds: float
    od: float
    pred_arbol_c: float   # predicción coagulante del árbol
    pred_arbol_f: float   # predicción floculante del árbol
    pred_mlp_c: float     # predicción coagulante del MLP
    pred_mlp_f: float     # predicción floculante del MLP
    gt_coag: float        # ground truth coagulante (prueba de jarras)
    gt_floc: float        # ground truth floculante
    timestamp: str = field(default_factory=lambda: datetime.now().isoformat())


class Arbitro:
    """
    Compara el MAE acumulado del Árbol vs. MLP sobre los últimos
    VENTANA_ARBITRO registros con ground truth real.
    Ajusta dinámicamente peso_mlp ∈ [0.0, 1.0].
    """

    def __init__(self, ventana: int = VENTANA_ARBITRO,
                 umbral_mejora: float = UMBRAL_MEJORA_RELATIVA):
        self.ventana       = ventana
        self.umbral_mejora = umbral_mejora
        self.historial: deque[RegistroPrediccion] = deque(maxlen=ventana)
        self.peso_mlp      = PESO_INICIAL_MLP
        self.peso_arbol    = PESO_INICIAL_ARBOL
        self.n_evaluaciones = 0

    @property
    def mlp_activo(self) -> bool:
        """True cuando el MLP tiene peso > 0."""
        return self.peso_mlp > 0.0

    def registrar(self, registro: RegistroPrediccion) -> None:
        self.historial.append(registro)
        self.n_evaluaciones += 1
        self._actualizar_pesos()

    def _actualizar_pesos(self) -> None:
        """Recalcula los pesos basado en MAE de la ventana actual."""
        if len(self.historial) < self.ventana // 2:
            return  # espera al menos la mitad de la ventana

        mae_arbol_c = np.mean([abs(r.pred_arbol_c - r.gt_coag) for r in self.historial])
        mae_arbol_f = np.mean([abs(r.pred_arbol_f - r.gt_floc) for r in self.historial])
        mae_mlp_c   = np.mean([abs(r.pred_mlp_c   - r.gt_coag) for r in self.historial])
        mae_mlp_f   = np.mean([abs(r.pred_mlp_f   - r.gt_floc) for r in self.historial])

        mae_arbol = (mae_arbol_c + mae_arbol_f) / 2
        mae_mlp   = (mae_mlp_c   + mae_mlp_f)   / 2

        if mae_arbol == 0:
            return

        mejora = (mae_arbol - mae_mlp) / mae_arbol  # positivo = MLP es mejor

        if mejora > self.umbral_mejora:
            # MLP consistentemente más preciso → darle peso gradualmente
            self.peso_mlp   = min(1.0, self.peso_mlp + 0.1)
            self.peso_arbol = 1.0 - self.peso_mlp
        elif mejora < -self.umbral_mejora:
            # Árbol más preciso → reducir peso del MLP
            self.peso_mlp   = max(0.0, self.peso_mlp - 0.1)
            self.peso_arbol = 1.0 - self.peso_mlp

    def estado(self) -> dict:
        return {
            "peso_arbol":     round(self.peso_arbol, 2),
            "peso_mlp":       round(self.peso_mlp, 2),
            "n_registros":    len(self.historial),
            "n_evaluaciones": self.n_evaluaciones,
            "mlp_activo":     self.mlp_activo,
        }


# ---------------------------------------------------------------------------
# 4. DATACLASSES DE RESULTADO
# ---------------------------------------------------------------------------

@dataclass
class DatosJarra:
    """
    Datos ingresados por el operador desde la UI (prueba de jarras).
    Representa un ciclo completo: condición inicial → tratamiento → resultado.
    """
    # Condición inicial del agua cruda
    ph_inicial: float
    temp_inicial: float
    tds_inicial: float
    od_inicial: float
    # Lo que el operador aplicó realmente
    dosis_coag_aplicada: float   # mg/L
    dosis_floc_aplicada: float   # mg/L
    # Resultado post-tratamiento (nuevas lecturas)
    ph_final: float
    temp_final: float
    tds_final: float
    od_final: float
    # Evaluación del resultado (opcional, para análisis futuro)
    resultado_exitoso: bool = True
    notas: str = ""
    timestamp: str = field(default_factory=lambda: datetime.now().isoformat())


@dataclass
class RecomendacionMLP:
    dosis_coagulante_mg_L: float
    dosis_floculante_mg_L: float
    fuente: str   # "arbol" | "mlp" | "combinado"
    peso_arbol: float
    peso_mlp: float
    n_muestras_reales: int
    mae_arbol_actual: Optional[float]
    mae_mlp_actual: Optional[float]

    def to_dict(self) -> dict:
        return {
            "dosis_coagulante_mg_L": round(self.dosis_coagulante_mg_L, 2),
            "dosis_floculante_mg_L": round(self.dosis_floculante_mg_L, 2),
            "fuente": self.fuente,
            "peso_arbol": round(self.peso_arbol, 2),
            "peso_mlp": round(self.peso_mlp, 2),
            "n_muestras_reales": self.n_muestras_reales,
            "mae_arbol": round(self.mae_arbol_actual, 4) if self.mae_arbol_actual else None,
            "mae_mlp":   round(self.mae_mlp_actual,   4) if self.mae_mlp_actual   else None,
        }


# ---------------------------------------------------------------------------
# 5. CLASE PRINCIPAL: MLP SHADOW MODE
# ---------------------------------------------------------------------------

class MLPShadowMode:
    """
    Componente B de Claritech.

    Uso típico:
        mlp = MLPShadowMode()
        mlp.inicializar()
        # La UI registra una prueba de jarras:
        rec = mlp.procesar_jarra(datos_jarra, pred_arbol_c, pred_arbol_f)
    """

    def __init__(self):
        self.scaler = StandardScaler()

        self.modelo = MLPRegressor(
            hidden_layer_sizes=(16, 8),
            activation="relu",
            solver="sgd",           # SGD soporta partial_fit de forma eficiente
            learning_rate="adaptive",
            learning_rate_init=0.01,
            max_iter=1,             # partial_fit controla las epochs manualmente
            warm_start=True,        # conserva pesos entre llamadas
            random_state=42,
        )

        self.arbitro          = Arbitro()
        self.buffer_jarras:   list[DatosJarra] = []
        self.n_muestras_reales = 0
        self._inicializado    = False

    # ------------------------------------------------------------------
    # 5.1  INICIALIZACIÓN CON DATOS TEÓRICOS
    # ------------------------------------------------------------------

    def inicializar(self, epochs_iniciales: int = 200,
                    verbose: bool = True) -> None:
        """
        Realiza el primer entrenamiento completo con datos teóricos de la tabla.
        Equivale al 'warm start' con conocimiento experto antes de ver datos reales.
        """
        X, y = _build_training_data()
        X_scaled = self.scaler.fit_transform(X)

        # Primer fit completo (no partial_fit) para inicializar pesos
        modelo_init = MLPRegressor(
            hidden_layer_sizes=(16, 8),
            activation="relu",
            solver="sgd",
            learning_rate="adaptive",
            learning_rate_init=0.01,
            max_iter=epochs_iniciales,
            warm_start=True,
            random_state=42,
        )
        modelo_init.fit(X_scaled, y)
        self.modelo = modelo_init
        self._inicializado = True

        if verbose:
            y_pred = self.modelo.predict(X_scaled)
            mae = np.mean(np.abs(y_pred - y), axis=0)
            print(f"[ComponenteB] Inicializado con {len(X)} muestras teóricas.")
            print(f"[ComponenteB] MAE inicial → coag: {mae[0]:.2f} mg/L | floc: {mae[1]:.3f} mg/L")

    # ------------------------------------------------------------------
    # 5.2  INFERENCIA (shadow — corre siempre en paralelo)
    # ------------------------------------------------------------------

    def predecir(self, ph: float, temp: float,
                 tds: float, od: float) -> tuple[float, float]:
        """
        Retorna (dosis_coag, dosis_floc) predichas por el MLP.
        Solo para uso interno del shadow mode; la salida final
        la calcula recomendar_combinado().
        """
        if not self._inicializado:
            raise RuntimeError("Llama a inicializar() antes de predecir().")
        X = self.scaler.transform([[ph, temp, tds, od]])
        pred = self.modelo.predict(X)[0]
        coag = float(np.clip(pred[0], *CLAMP_COAG))
        floc = float(np.clip(pred[1], *CLAMP_FLOC))
        return coag, floc

    # ------------------------------------------------------------------
    # 5.3  RECOMENDACIÓN COMBINADA (árbol + MLP ponderado)
    # ------------------------------------------------------------------

    def recomendar_combinado(
        self,
        ph: float, temp: float, tds: float, od: float,
        pred_arbol_coag: float, pred_arbol_floc: float,
    ) -> RecomendacionMLP:
        """
        Combina la predicción del árbol y del MLP según los pesos del árbitro.
        Siempre toma como base segura la predicción del árbol.
        """
        mlp_coag, mlp_floc = self.predecir(ph, temp, tds, od)

        w_a = self.arbitro.peso_arbol
        w_m = self.arbitro.peso_mlp

        coag_final = w_a * pred_arbol_coag + w_m * mlp_coag
        floc_final = w_a * pred_arbol_floc + w_m * mlp_floc

        coag_final = float(np.clip(coag_final, *CLAMP_COAG))
        floc_final = float(np.clip(floc_final, *CLAMP_FLOC))

        # Fuente descriptiva
        if w_m == 0.0:
            fuente = "arbol"
        elif w_a == 0.0:
            fuente = "mlp"
        else:
            fuente = "combinado"

        # MAE de la ventana actual (si hay historial)
        mae_a = mae_m = None
        if len(self.arbitro.historial) > 0:
            mae_a = np.mean([abs(r.pred_arbol_c - r.gt_coag) for r in self.arbitro.historial])
            mae_m = np.mean([abs(r.pred_mlp_c   - r.gt_coag) for r in self.arbitro.historial])

        return RecomendacionMLP(
            dosis_coagulante_mg_L=coag_final,
            dosis_floculante_mg_L=floc_final,
            fuente=fuente,
            peso_arbol=w_a,
            peso_mlp=w_m,
            n_muestras_reales=self.n_muestras_reales,
            mae_arbol_actual=mae_a,
            mae_mlp_actual=mae_m,
        )

    # ------------------------------------------------------------------
    # 5.4  INGESTA DE PRUEBA DE JARRAS (punto de entrada desde la UI)
    # ------------------------------------------------------------------

    def procesar_jarra(
        self,
        datos: DatosJarra,
        pred_arbol_coag: float,
        pred_arbol_floc: float,
    ) -> RecomendacionMLP:
        """
        Punto de entrada principal desde la UI al registrar una prueba de jarras.

        1. Obtiene la predicción del MLP para las condiciones iniciales.
        2. Registra ambas predicciones + ground truth en el árbitro.
        3. Si hay suficientes muestras en buffer, hace partial_fit.
        4. Retorna la recomendación combinada actualizada.

        Parámetros
        ----------
        datos            : DatosJarra con condiciones iniciales, dosis aplicadas
                           y condiciones post-tratamiento.
        pred_arbol_coag  : dosis de coagulante recomendada por el Componente A.
        pred_arbol_floc  : dosis de floculante recomendada por el Componente A.
        """
        # Solo aprendemos de tratamientos que el operador marcó como exitosos
        if not datos.resultado_exitoso:
            print(f"[ComponenteB] Jarra marcada como no exitosa — omitida del aprendizaje.")
            return self.recomendar_combinado(
                datos.ph_inicial, datos.temp_inicial,
                datos.tds_inicial, datos.od_inicial,
                pred_arbol_coag, pred_arbol_floc,
            )

        # Predicción shadow del MLP
        mlp_coag, mlp_floc = self.predecir(
            datos.ph_inicial, datos.temp_inicial,
            datos.tds_inicial, datos.od_inicial,
        )

        # Registrar en árbitro con el GT real (lo que el operador realmente aplicó)
        self.arbitro.registrar(RegistroPrediccion(
            ph=datos.ph_inicial, temp=datos.temp_inicial,
            tds=datos.tds_inicial, od=datos.od_inicial,
            pred_arbol_c=pred_arbol_coag, pred_arbol_f=pred_arbol_floc,
            pred_mlp_c=mlp_coag,          pred_mlp_f=mlp_floc,
            gt_coag=datos.dosis_coag_aplicada,
            gt_floc=datos.dosis_floc_aplicada,
        ))

        # Acumular en buffer para partial_fit
        self.buffer_jarras.append(datos)
        self.n_muestras_reales += 1

        # Reentrenar si el buffer alcanzó el mínimo
        if len(self.buffer_jarras) >= MIN_BATCH_REENTRENAMIENTO:
            self._partial_fit_batch()

        return self.recomendar_combinado(
            datos.ph_inicial, datos.temp_inicial,
            datos.tds_inicial, datos.od_inicial,
            pred_arbol_coag, pred_arbol_floc,
        )

    def _partial_fit_batch(self) -> None:
        """Reentrenamiento incremental con el buffer acumulado."""
        X = np.array([
            [d.ph_inicial, d.temp_inicial, d.tds_inicial, d.od_inicial]
            for d in self.buffer_jarras
        ])
        y = np.array([
            [d.dosis_coag_aplicada, d.dosis_floc_aplicada]
            for d in self.buffer_jarras
        ])

        X_scaled = self.scaler.transform(X)

        # partial_fit: actualiza pesos sin olvidar lo aprendido antes
        for _ in range(10):  # mini-epochs por batch
            self.modelo.partial_fit(X_scaled, y)

        mae = np.mean(np.abs(self.modelo.predict(X_scaled) - y), axis=0)
        print(f"[ComponenteB] partial_fit con {len(self.buffer_jarras)} muestras. "
              f"MAE batch → coag: {mae[0]:.2f} | floc: {mae[1]:.3f}")
        print(f"[ComponenteB] Estado árbitro: {self.arbitro.estado()}")

        self.buffer_jarras.clear()

    # ------------------------------------------------------------------
    # 5.5  PERSISTENCIA
    # ------------------------------------------------------------------

    def guardar(self, ruta: str = MODEL_PATH) -> None:
        payload = {
            "modelo":             self.modelo,
            "scaler":             self.scaler,
            "arbitro_pesos":      {"peso_mlp": self.arbitro.peso_mlp,
                                   "peso_arbol": self.arbitro.peso_arbol},
            "n_muestras_reales":  self.n_muestras_reales,
            "inicializado":       self._inicializado,
        }
        joblib.dump(payload, ruta)
        print(f"[ComponenteB] Guardado → {ruta}")

    def cargar(self, ruta: str = MODEL_PATH) -> None:
        if not os.path.exists(ruta):
            raise FileNotFoundError(f"No encontrado: {ruta}")
        p = joblib.load(ruta)
        self.modelo              = p["modelo"]
        self.scaler              = p["scaler"]
        self.arbitro.peso_mlp   = p["arbitro_pesos"]["peso_mlp"]
        self.arbitro.peso_arbol = p["arbitro_pesos"]["peso_arbol"]
        self.n_muestras_reales  = p["n_muestras_reales"]
        self._inicializado      = p["inicializado"]
        print(f"[ComponenteB] Cargado. Muestras reales acumuladas: {self.n_muestras_reales}")


# ---------------------------------------------------------------------------
# 6. DEMO
# ---------------------------------------------------------------------------

def _demo():
    from componente_a_arbol_decision import AgenteReactivoBaseline

    print("=" * 65)
    print("  CLARITECH — Componente B: MLP Shadow Mode (Demo)")
    print("=" * 65)

    # Inicializar ambos componentes
    arbol = AgenteReactivoBaseline()
    arbol.entrenar()

    mlp = MLPShadowMode()
    mlp.inicializar(verbose=True)

    # --- Fase 1: Sin datos reales — árbol tiene control total ---
    print("\n── Fase 1: Sin datos reales (MLP en shadow puro) ─────────")
    rec_a = arbol.recomendar(7.2, 27.0, 350.0, 5.0)
    rec_b = mlp.recomendar_combinado(
        7.2, 27.0, 350.0, 5.0,
        rec_a.dosis_coagulante_mg_L, rec_a.dosis_floculante_mg_L
    )
    print(f"  Árbol  → coag: {rec_a.dosis_coagulante_mg_L} mg/L | floc: {rec_a.dosis_floculante_mg_L} mg/L")
    print(f"  MLP    → {rec_b.to_dict()}")

    # --- Fase 2: Simulación de 12 pruebas de jarras ingresadas por operador ---
    print("\n── Fase 2: Ingesta de pruebas de jarras (UI) ─────────────")

    jarras_simuladas = [
        # Operador aplica dosis ligeramente distintas a las del árbol
        # (conocimiento local de la planta de Altamira)
        DatosJarra(7.0, 28.0, 350.0, 5.0,  55.0, 1.8,  7.2, 27.5, 180.0, 6.2),
        DatosJarra(7.2, 27.0, 380.0, 4.8,  58.0, 2.0,  7.3, 27.0, 160.0, 6.5),
        DatosJarra(7.5, 29.0, 300.0, 5.5,  45.0, 1.5,  7.4, 28.5, 140.0, 6.8),
        DatosJarra(6.8, 26.0, 420.0, 4.5,  62.0, 2.2,  7.0, 26.0, 200.0, 5.9),
        DatosJarra(7.3, 30.0, 280.0, 6.0,  40.0, 1.6,  7.3, 29.5, 130.0, 7.0),
        DatosJarra(7.1, 27.5, 360.0, 5.2,  57.0, 1.9,  7.2, 27.0, 165.0, 6.4),
        DatosJarra(7.4, 28.0, 320.0, 5.8,  48.0, 1.7,  7.3, 27.8, 145.0, 6.7),
        DatosJarra(6.9, 26.5, 400.0, 4.6,  60.0, 2.1,  7.1, 26.3, 190.0, 6.1),
        DatosJarra(7.6, 29.5, 260.0, 6.2,  38.0, 1.4,  7.4, 29.2, 120.0, 7.2),
        DatosJarra(7.0, 27.0, 390.0, 5.0,  59.0, 2.0,  7.2, 26.8, 170.0, 6.3),
        DatosJarra(7.3, 28.5, 340.0, 5.3,  52.0, 1.8,  7.3, 28.2, 155.0, 6.6),
        DatosJarra(7.2, 27.0, 370.0, 4.9,  56.0, 1.9,  7.2, 26.9, 162.0, 6.4),
    ]

    for i, jarra in enumerate(jarras_simuladas, 1):
        rec_a = arbol.recomendar(
            jarra.ph_inicial, jarra.temp_inicial,
            jarra.tds_inicial, jarra.od_inicial
        )
        rec_b = mlp.procesar_jarra(jarra, rec_a.dosis_coagulante_mg_L,
                                         rec_a.dosis_floculante_mg_L)
        if i % 5 == 0 or i == len(jarras_simuladas):
            print(f"  Jarra #{i:>2} | fuente={rec_b.fuente} | "
                  f"peso_arbol={rec_b.peso_arbol} | peso_mlp={rec_b.peso_mlp} | "
                  f"coag={rec_b.dosis_coagulante_mg_L:.1f} mg/L | "
                  f"floc={rec_b.dosis_floculante_mg_L:.2f} mg/L")

    # --- Resultado final del árbitro ---
    print(f"\n── Estado final del árbitro ───────────────────────────────")
    print(f"  {mlp.arbitro.estado()}")

    mlp.guardar()


if __name__ == "__main__":
    _demo()
