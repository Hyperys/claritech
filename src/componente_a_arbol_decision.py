"""
Claritech - Componente A: Agente Reactivo Baseline
====================================================
Árbol de Decisión (CART via scikit-learn) para recomendación de
coagulantes y floculantes en planta potabilizadora.

Entradas : pH, Temperatura (°C), TDS (mg/L), OD (mg/L)
Salidas  : coagulante recomendado, dosis coagulante (mg/L),
           floculante recomendado, dosis floculante (mg/L),
           alertas de ajuste de pH

Fuente de reglas: Tabla de Dosificación General Claritech
                  + datos específicos Altamira, Tamaulipas.

Restricciones: 100 % local (Edge), sin APIs externas.
"""

import numpy as np
import joblib
import os
from dataclasses import dataclass
from typing import Optional
from sklearn.tree import DecisionTreeRegressor, DecisionTreeClassifier, export_text
from sklearn.preprocessing import LabelEncoder

# ---------------------------------------------------------------------------
# 1. CONSTANTES Y RANGOS SEGUROS
# ---------------------------------------------------------------------------

# Rangos físicamente posibles para validación de entrada
SENSOR_RANGES = {
    "ph":   (0.0, 14.0),
    "temp": (0.0, 50.0),   # °C — rango realista para agua superficial
    "tds":  (0.0, 3000.0), # mg/L
    "od":   (0.0, 20.0),   # mg/L
}

# Etiquetas de coagulantes y floculantes
COAGULANTES = ["PAC", "Sulfato_Aluminio", "Cloruro_Ferrico", "PAC_Aeracion"]
FLOCULANTES  = ["PAM_anionico", "PAM_cationico", "PAM"]

# Umbrales de pH que requieren corrección química
PH_ACIDO    = 6.5
PH_ALCALINO = 8.5

# ---------------------------------------------------------------------------
# 2. DATOS DE ENTRENAMIENTO SINTÉTICOS (basados en tabla de dosificación)
# ---------------------------------------------------------------------------
# Cada fila: [pH, Temp, TDS, OD] → target
# Se usan rangos medios de cada condición para construir el dataset sintético.
# El árbol CART interpolará entre ellos.

def _build_training_data():
    """
    Construye el dataset sintético a partir de las reglas de la tabla.
    Retorna X (features), y_coag_clase, y_floc_clase,
    y_dosis_coag, y_dosis_floc.
    """

    # Formato: [pH, Temp, TDS, OD,
    #           coag_idx, floc_idx, dosis_coag_mid, dosis_floc_mid]
    # Índices: coag → COAGULANTES list, floc → FLOCULANTES list
    PAC   = COAGULANTES.index("PAC")
    SULF  = COAGULANTES.index("Sulfato_Aluminio")
    FERR  = COAGULANTES.index("Cloruro_Ferrico")
    PACA  = COAGULANTES.index("PAC_Aeracion")

    PAMA  = FLOCULANTES.index("PAM_anionico")
    PAMC  = FLOCULANTES.index("PAM_cationico")
    PAM   = FLOCULANTES.index("PAM")

    # --- Reglas de pH ---
    # pH < 6.5 (ácido) → PAC 60-80 → mid=70, PAM aniónico 0.5-2 → mid=1.25
    # pH 6.5-8.5 (óptimo) → PAC o Sulf 15-40 → mid=27.5, PAM aniónico 0.1-10 → mid=5
    # pH > 8.5 (alcalino) → Cloruro Férrico 40-70 → mid=55, PAM catiónico 1-3 → mid=2

    # --- Reglas de Temperatura ---
    # Temp < 15 → PAC 25-35 → mid=30, PAM 0.5-2 → mid=1.25
    # Temp 20-35 → Sulfato Al 20-30 → mid=25, PAM aniónico 1-2 → mid=1.5
    # Temp > 35 → PAC 15-25 → mid=20, PAM 0.1-1 → mid=0.55

    # --- Reglas de TDS ---
    # TDS > 500 → Cloruro Férrico 50-80 → mid=65, PAM aniónico 2-5 → mid=3.5
    # TDS 200-500 → PAC 20-40 → mid=30, PAM 1-3 → mid=2

    # --- OD bajo ---
    # OD < 2 → PAC+Aireación 40-60 → mid=50, PAM 1-2 → mid=1.5

    # --- Dato específico Altamira ---
    # PAC 60 mg/L — incorporado como punto de referencia regional
    #   condición típica: pH≈7, Temp≈28, TDS≈350, OD≈5

    rows = [
        # [pH,   Temp,  TDS,   OD,    coag, floc, d_coag, d_floc]
        # ── pH ácido ──────────────────────────────────────────────
        [5.0,  25.0,  200.0, 6.0,   PAC,  PAMA, 70.0,  1.25],
        [5.5,  28.0,  150.0, 7.0,   PAC,  PAMA, 68.0,  1.0 ],
        [6.0,  22.0,  300.0, 5.5,   PAC,  PAMA, 65.0,  1.5 ],
        # ── pH óptimo ─────────────────────────────────────────────
        [7.0,  25.0,  250.0, 6.0,   PAC,  PAMA, 27.5,  5.0 ],
        [7.5,  28.0,  300.0, 6.5,   SULF, PAMA, 27.5,  4.0 ],
        [8.0,  30.0,  200.0, 7.0,   PAC,  PAMA, 25.0,  3.0 ],
        # ── Dato regional Altamira (pH óptimo + PAC 60) ───────────
        [7.0,  28.0,  350.0, 5.0,   PAC,  PAMA, 60.0,  2.0 ],
        # ── pH alcalino ───────────────────────────────────────────
        [9.0,  25.0,  200.0, 5.0,   FERR, PAMC, 55.0,  2.0 ],
        [9.5,  28.0,  250.0, 6.0,   FERR, PAMC, 57.0,  2.5 ],
        [10.0, 22.0,  300.0, 4.0,   FERR, PAMC, 60.0,  2.0 ],
        # ── Temperatura fría (<15°C) ──────────────────────────────
        [7.0,  10.0,  200.0, 8.0,   PAC,  PAM,  30.0,  1.25],
        [7.5,  12.0,  250.0, 7.5,   PAC,  PAM,  30.0,  1.5 ],
        [6.8,  8.0,   150.0, 9.0,   PAC,  PAM,  32.0,  1.0 ],
        # ── Temperatura óptima (20-35°C) ──────────────────────────
        [7.2,  25.0,  200.0, 6.0,   SULF, PAMA, 25.0,  1.5 ],
        [7.5,  30.0,  220.0, 5.5,   SULF, PAMA, 25.0,  1.75],
        [7.0,  22.0,  180.0, 7.0,   SULF, PAMA, 25.0,  1.5 ],
        # ── Temperatura alta (>35°C) ──────────────────────────────
        [7.0,  38.0,  200.0, 4.5,   PAC,  PAM,  20.0,  0.55],
        [7.5,  40.0,  250.0, 4.0,   PAC,  PAM,  20.0,  0.5 ],
        # ── TDS alto (>500 mg/L) ──────────────────────────────────
        [7.0,  25.0,  600.0, 5.0,   FERR, PAMA, 65.0,  3.5 ],
        [7.5,  28.0,  800.0, 5.5,   FERR, PAMA, 70.0,  4.0 ],
        [7.2,  22.0,  1000.0,4.5,   FERR, PAMA, 75.0,  4.5 ],
        # ── TDS medio (200-500 mg/L) ──────────────────────────────
        [7.0,  25.0,  300.0, 6.0,   PAC,  PAM,  30.0,  2.0 ],
        [7.5,  28.0,  400.0, 5.5,   PAC,  PAM,  32.0,  2.5 ],
        # ── OD bajo (<2 mg/L) ─────────────────────────────────────
        [7.0,  25.0,  300.0, 1.5,   PACA, PAM,  50.0,  1.5 ],
        [7.5,  28.0,  250.0, 1.0,   PACA, PAM,  52.0,  1.5 ],
        [6.8,  22.0,  200.0, 0.5,   PACA, PAM,  55.0,  1.75],
    ]

    arr = np.array(rows, dtype=float)
    X          = arr[:, :4]
    y_coag_cls = arr[:, 4].astype(int)
    y_floc_cls = arr[:, 5].astype(int)
    y_dosis_c  = arr[:, 6]
    y_dosis_f  = arr[:, 7]

    return X, y_coag_cls, y_floc_cls, y_dosis_c, y_dosis_f


# ---------------------------------------------------------------------------
# 3. DATACLASS DE RESULTADO
# ---------------------------------------------------------------------------

@dataclass
class RecomendacionDosificacion:
    coagulante: str
    dosis_coagulante_mg_L: float
    floculante: str
    dosis_floculante_mg_L: float
    alerta_ph: Optional[str]
    alerta_od: Optional[str]
    fuente: str  # "arbol_decision" siempre para este componente
    confianza: str  # "alta" | "media" | "baja" (basada en profundidad del árbol)

    def to_dict(self) -> dict:
        return {
            "coagulante": self.coagulante,
            "dosis_coagulante_mg_L": round(self.dosis_coagulante_mg_L, 2),
            "floculante": self.floculante,
            "dosis_floculante_mg_L": round(self.dosis_floculante_mg_L, 2),
            "alerta_ph": self.alerta_ph,
            "alerta_od": self.alerta_od,
            "fuente": self.fuente,
            "confianza": self.confianza,
        }


# ---------------------------------------------------------------------------
# 4. CLASE PRINCIPAL: AGENTE REACTIVO BASELINE
# ---------------------------------------------------------------------------

class AgenteReactivoBaseline:
    """
    Componente A de Claritech.

    Encapsula dos árboles CART de scikit-learn:
      - clf_coag  : clasificador → tipo de coagulante
      - clf_floc  : clasificador → tipo de floculante
      - reg_coag  : regresor    → dosis coagulante (mg/L)
      - reg_floc  : regresor    → dosis floculante (mg/L)

    Todos operan sobre el mismo vector de 4 variables: [pH, Temp, TDS, OD].
    """

    MODEL_PATH = "claritech_componente_a.joblib"

    def __init__(self, max_depth_clf: int = 5, max_depth_reg: int = 4):
        self.max_depth_clf = max_depth_clf
        self.max_depth_reg = max_depth_reg

        # Encoders para etiquetas de texto
        self.le_coag = LabelEncoder().fit(COAGULANTES)
        self.le_floc = LabelEncoder().fit(FLOCULANTES)

        # Modelos
        self.clf_coag = DecisionTreeClassifier(
            max_depth=self.max_depth_clf,
            criterion="gini",
            random_state=42,
        )
        self.clf_floc = DecisionTreeClassifier(
            max_depth=self.max_depth_clf,
            criterion="gini",
            random_state=42,
        )
        self.reg_coag = DecisionTreeRegressor(
            max_depth=self.max_depth_reg,
            criterion="squared_error",
            random_state=42,
        )
        self.reg_floc = DecisionTreeRegressor(
            max_depth=self.max_depth_reg,
            criterion="squared_error",
            random_state=42,
        )
        self._entrenado = False

    # ------------------------------------------------------------------
    # 4.1  ENTRENAMIENTO
    # ------------------------------------------------------------------

    def entrenar(self, X=None, y_coag=None, y_floc=None,
                 y_dosis_c=None, y_dosis_f=None) -> None:
        """
        Entrena los 4 árboles.
        Si no se pasan datos, usa el dataset sintético basado en la tabla.
        """
        if X is None:
            X, y_coag, y_floc, y_dosis_c, y_dosis_f = _build_training_data()

        self.clf_coag.fit(X, y_coag)
        self.clf_floc.fit(X, y_floc)
        self.reg_coag.fit(X, y_dosis_c)
        self.reg_floc.fit(X, y_dosis_f)
        self._entrenado = True
        print("[ComponenteA] Modelos entrenados correctamente.")

    # ------------------------------------------------------------------
    # 4.2  VALIDACIÓN DE ENTRADAS
    # ------------------------------------------------------------------

    @staticmethod
    def _validar_vector(ph: float, temp: float, tds: float, od: float) -> list[str]:
        """
        Valida que los valores del sensor estén dentro de rangos físicos posibles.
        Retorna lista de mensajes de error (vacía si todo OK).
        """
        errores = []
        valores = {"ph": ph, "temp": temp, "tds": tds, "od": od}
        for param, val in valores.items():
            lo, hi = SENSOR_RANGES[param]
            if not (lo <= val <= hi):
                errores.append(
                    f"SENSOR ERROR: {param}={val} fuera de rango [{lo}, {hi}]"
                )
        return errores

    # ------------------------------------------------------------------
    # 4.3  ALERTAS QUÍMICAS DETERMINISTAS
    # ------------------------------------------------------------------

    @staticmethod
    def _generar_alertas(ph: float, od: float) -> tuple[Optional[str], Optional[str]]:
        """
        Genera alertas de ajuste químico basadas en reglas duras.
        Estas alertas son INDEPENDIENTES del árbol y siempre se evalúan.
        """
        alerta_ph = None
        alerta_od = None

        if ph > PH_ALCALINO:
            alerta_ph = (
                f"⚠️ pH={ph:.2f} ALCALINO — Agregar H₂SO₄ para ajustar a "
                f"{PH_ACIDO}-{PH_ALCALINO}"
            )
        elif ph < PH_ACIDO:
            alerta_ph = (
                f"⚠️ pH={ph:.2f} ÁCIDO — Agregar NaOH para ajustar a "
                f"{PH_ACIDO}-{PH_ALCALINO}"
            )

        if od < 2.0:
            alerta_od = (
                f"🚨 OD={od:.2f} mg/L CRÍTICO — Activar aireación forzada "
                f"antes de coagulación"
            )

        return alerta_ph, alerta_od

    # ------------------------------------------------------------------
    # 4.4  INFERENCIA PRINCIPAL
    # ------------------------------------------------------------------

    def recomendar(self, ph: float, temp: float, tds: float,
                   od: float) -> RecomendacionDosificacion:
        """
        Recibe las 4 lecturas de sensores y retorna una recomendación completa.

        Parámetros
        ----------
        ph   : pH del agua cruda
        temp : Temperatura en °C
        tds  : Sólidos Disueltos Totales en mg/L
        od   : Oxígeno Disuelto en mg/L

        Retorna
        -------
        RecomendacionDosificacion — objeto con toda la recomendación y alertas
        """
        if not self._entrenado:
            raise RuntimeError(
                "El agente no ha sido entrenado. Llama a .entrenar() primero."
            )

        # Validación de sensores
        errores = self._validar_vector(ph, temp, tds, od)
        if errores:
            raise ValueError(f"Lecturas de sensor inválidas:\n" + "\n".join(errores))

        # Vector de entrada
        X_in = np.array([[ph, temp, tds, od]])

        # Predicciones de clasificación
        coag_idx  = int(self.clf_coag.predict(X_in)[0])
        floc_idx  = int(self.clf_floc.predict(X_in)[0])

        # Predicciones de regresión (dosis)
        dosis_c = float(self.reg_coag.predict(X_in)[0])
        dosis_f = float(self.reg_floc.predict(X_in)[0])

        # Clamp de seguridad: dosis nunca fuera de límites absolutos de la tabla
        dosis_c = float(np.clip(dosis_c, 10.0, 80.0))
        dosis_f = float(np.clip(dosis_f, 0.1, 10.0))

        # Alertas deterministas
        alerta_ph, alerta_od = self._generar_alertas(ph, od)

        # Confianza proxy: basada en cuántos vecinos de entrenamiento
        # caen cerca del punto (estimación simple por hoja del árbol)
        confianza = self._estimar_confianza(X_in)

        return RecomendacionDosificacion(
            coagulante=COAGULANTES[coag_idx],
            dosis_coagulante_mg_L=dosis_c,
            floculante=FLOCULANTES[floc_idx],
            dosis_floculante_mg_L=dosis_f,
            alerta_ph=alerta_ph,
            alerta_od=alerta_od,
            fuente="arbol_decision",
            confianza=confianza,
        )

    def _estimar_confianza(self, X_in: np.ndarray) -> str:
        """
        Estima confianza basada en cuántas muestras de entrenamiento
        cayeron en la misma hoja que el punto de inferencia.
        """
        hoja      = self.clf_coag.apply(X_in)[0]
        n_muestras = self.clf_coag.tree_.n_node_samples[hoja]
        if n_muestras >= 3:
            return "alta"
        elif n_muestras == 2:
            return "media"
        else:
            return "baja"

    # ------------------------------------------------------------------
    # 4.5  PERSISTENCIA EN DISCO (Edge-safe con joblib)
    # ------------------------------------------------------------------

    def guardar(self, ruta: str = MODEL_PATH) -> None:
        """Serializa los modelos en un archivo .joblib local."""
        payload = {
            "clf_coag":    self.clf_coag,
            "clf_floc":    self.clf_floc,
            "reg_coag":    self.reg_coag,
            "reg_floc":    self.reg_floc,
            "entrenado":   self._entrenado,
        }
        joblib.dump(payload, ruta)
        print(f"[ComponenteA] Modelos guardados en → {ruta}")

    def cargar(self, ruta: str = MODEL_PATH) -> None:
        """Carga modelos desde disco (inicio rápido en edge)."""
        if not os.path.exists(ruta):
            raise FileNotFoundError(f"No se encontró el modelo en: {ruta}")
        payload = joblib.load(ruta)
        self.clf_coag  = payload["clf_coag"]
        self.clf_floc  = payload["clf_floc"]
        self.reg_coag  = payload["reg_coag"]
        self.reg_floc  = payload["reg_floc"]
        self._entrenado = payload["entrenado"]
        print(f"[ComponenteA] Modelos cargados desde → {ruta}")

    # ------------------------------------------------------------------
    # 4.6  EXPLICABILIDAD — imprime las reglas del árbol en texto
    # ------------------------------------------------------------------

    def exportar_reglas(self) -> str:
        """
        Retorna una representación en texto de las reglas del árbol
        de clasificación de coagulantes (para auditoria del operador).
        """
        if not self._entrenado:
            return "Árbol no entrenado."
        feature_names = ["pH", "Temp_C", "TDS_mg_L", "OD_mg_L"]
        return export_text(
            self.clf_coag,
            feature_names=feature_names,
        )


# ---------------------------------------------------------------------------
# 5. DEMO / PRUEBA RÁPIDA
# ---------------------------------------------------------------------------

def _demo():
    agente = AgenteReactivoBaseline()
    agente.entrenar()

    casos_prueba = [
        # (pH,  Temp, TDS,   OD,   descripcion)
        (5.8,  25.0, 200.0, 6.0,  "pH ácido, condiciones normales"),
        (7.2,  27.0, 350.0, 5.0,  "Condición típica Altamira"),
        (9.1,  28.0, 200.0, 5.5,  "pH muy alcalino"),
        (7.0,  10.0, 250.0, 8.0,  "Agua fría de temporada"),
        (7.5,  25.0, 700.0, 4.0,  "TDS alto, agua dura"),
        (7.3,  26.0, 300.0, 1.2,  "OD crítico — riesgo anóxico"),
        (7.0,  40.0, 200.0, 4.5,  "Temperatura extrema"),
    ]

    print("=" * 65)
    print("  CLARITECH — Componente A: Árbol de Decisión (Demo)")
    print("=" * 65)

    for ph, temp, tds, od, desc in casos_prueba:
        print(f"\n{'─'*60}")
        print(f"  Caso: {desc}")
        print(f"  Entrada → pH={ph}, Temp={temp}°C, TDS={tds} mg/L, OD={od} mg/L")
        try:
            rec = agente.recomendar(ph, temp, tds, od)
            r = rec.to_dict()
            print(f"  Coagulante : {r['coagulante']} @ {r['dosis_coagulante_mg_L']} mg/L")
            print(f"  Floculante : {r['floculante']} @ {r['dosis_floculante_mg_L']} mg/L")
            print(f"  Confianza  : {r['confianza']}")
            if r["alerta_ph"]:
                print(f"  {r['alerta_ph']}")
            if r["alerta_od"]:
                print(f"  {r['alerta_od']}")
        except ValueError as e:
            print(f"  ❌ Error de validación: {e}")

    print(f"\n{'='*65}")
    print("\n── Reglas del árbol (coagulante) ──")
    print(agente.exportar_reglas())

    # Persistencia
    agente.guardar("claritech_componente_a.joblib")


if __name__ == "__main__":
    _demo()
