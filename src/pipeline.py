"""
Claritech - Pipeline Orquestador
=================================
Punto de entrada único para la UI. Coordina los tres componentes en
una sola llamada y retorna una respuesta unificada.

Flujo:
  1. Valida la entrada.
  2. Componente C evalúa anomalías (paralelo, no bloqueante).
  3. Componente A genera recomendación base (árbol).
  4. Componente B combina árbol + MLP según pesos del árbitro.
  5. Retorna RespuestaPipeline unificada.

Para ingesta de pruebas de jarras (aprendizaje continuo):
  → pipeline.registrar_jarra(datos_jarra)

Restricciones: 100 % local (Edge), sin APIs externas.
"""

import os
import json
import numpy as np
from dataclasses import dataclass, asdict
from typing import Optional
from datetime import datetime

from componente_a_arbol_decision import (
    AgenteReactivoBaseline,
    RecomendacionDosificacion,
    SENSOR_RANGES,
)
from componente_b_mlp_shadow import (
    MLPShadowMode,
    DatosJarra,
    RecomendacionMLP,
)
from componente_c_autoencoder import (
    DetectorAnomalias,
    ResultadoAnomalia,
)
from componente_d_potabilidad import (
    ClasificadorPotabilidad,
    ResultadoPotabilidad,
)

# ---------------------------------------------------------------------------
# 1. CONSTANTES
# ---------------------------------------------------------------------------

LOG_PATH = "claritech_pipeline_log.jsonl"   # log de inferencias (jsonlines)

# ---------------------------------------------------------------------------
# 2. DATACLASS DE RESPUESTA UNIFICADA
# ---------------------------------------------------------------------------

@dataclass
class RespuestaPipeline:
    # ── Dosificación final ───────────────────────────────────────────────
    coagulante: str
    dosis_coagulante_mg_L: float
    floculante: str
    dosis_floculante_mg_L: float

    # ── Trazabilidad ─────────────────────────────────────────────────────
    fuente: str          # "arbol" | "combinado"
    peso_arbol: float
    peso_mlp: float
    n_muestras_reales: int
    confianza_arbol: str # "alta" | "media" | "baja"

    # ── Anomalías ────────────────────────────────────────────────────────
    anomalia_detectada: bool
    nivel_alerta_anomalia: str          # "normal" | "advertencia" | "critico"
    variables_sospechosas: list[str]
    error_reconstruccion: float
    umbral_anomalia: float

    # ── Alertas químicas deterministas ───────────────────────────────────
    alerta_ph: Optional[str]
    alerta_od: Optional[str]
    mensaje_anomalia: Optional[str]

    # ── Potabilidad (Componente D) ───────────────────────────────────────
    es_potable: bool
    probabilidad_potable: float
    mensaje_potabilidad: str

    # ── Meta ─────────────────────────────────────────────────────────────
    timestamp: str

    def to_dict(self) -> dict:
        return asdict(self)

    def resumen(self) -> str:
        """Representación legible para logs y consola."""
        lineas = [
            f"  Coagulante : {self.coagulante} @ {self.dosis_coagulante_mg_L} mg/L",
            f"  Floculante : {self.floculante} @ {self.dosis_floculante_mg_L} mg/L",
            f"  Fuente     : {self.fuente} (árbol={self.peso_arbol} | mlp={self.peso_mlp})",
            f"  Anomalía   : {self.nivel_alerta_anomalia} "
            f"(err={self.error_reconstruccion:.4f} / umbral={self.umbral_anomalia:.4f})",
        ]
        if self.alerta_ph:
            lineas.append(f"  {self.alerta_ph}")
        if self.alerta_od:
            lineas.append(f"  {self.alerta_od}")
        if self.mensaje_anomalia:
            lineas.append(f"  {self.mensaje_anomalia}")
        lineas.append(f"  Potabilidad: {'APTA' if self.es_potable else 'NO APTA'} ({self.probabilidad_potable*100:.2f}%)")
        return "\n".join(lineas)


# ---------------------------------------------------------------------------
# 3. PIPELINE PRINCIPAL
# ---------------------------------------------------------------------------

class ClariTechPipeline:
    """
    Orquestador principal de Claritech.

    Uso básico:
        pipeline = ClariTechPipeline()
        pipeline.inicializar()
        respuesta = pipeline.evaluar(ph=7.2, temp=27.0, tds=350.0, od=5.0)

    Ingesta de prueba de jarras (aprendizaje continuo):
        datos = DatosJarra(ph_inicial=7.2, temp_inicial=27.0, ...)
        respuesta = pipeline.registrar_jarra(datos)
    """

    def __init__(
        self,
        ruta_modelo_a: str = "claritech_componente_a.joblib",
        ruta_modelo_b: str = "claritech_componente_b.joblib",
        ruta_modelo_c: str = "claritech_componente_c.pt",
        ruta_modelo_d: str = "claritech_componente_d.joblib",
        log_path: str = LOG_PATH,
        verbose: bool = True,
    ):
        self.ruta_a   = ruta_modelo_a
        self.ruta_b   = ruta_modelo_b
        self.ruta_c   = ruta_modelo_c
        self.ruta_d   = ruta_modelo_d
        self.log_path = log_path
        self.verbose  = verbose

        self.componente_a = AgenteReactivoBaseline()
        self.componente_b = MLPShadowMode()
        self.componente_c = DetectorAnomalias()
        self.componente_d = ClasificadorPotabilidad(self.ruta_d)

    # ------------------------------------------------------------------
    # 3.1  INICIALIZACIÓN
    # ------------------------------------------------------------------

    def inicializar(self) -> None:
        """
        Carga modelos desde disco si existen; los entrena desde cero si no.
        Llamar una sola vez al arrancar la aplicación.
        """
        self._log_sistema("Inicializando pipeline Claritech...")

        # Componente A
        if os.path.exists(self.ruta_a):
            self.componente_a.cargar(self.ruta_a)
        else:
            self._log_sistema("Componente A: entrenando con datos teóricos...")
            self.componente_a.entrenar()
            self.componente_a.guardar(self.ruta_a)

        # Componente B
        if os.path.exists(self.ruta_b):
            self.componente_b.cargar(self.ruta_b)
        else:
            self._log_sistema("Componente B: inicializando con datos teóricos...")
            self.componente_b.inicializar(verbose=self.verbose)
            self.componente_b.guardar(self.ruta_b)

        # Componente C
        if os.path.exists(self.ruta_c):
            self.componente_c.cargar(self.ruta_c)
        else:
            self._log_sistema("Componente C: calibrando autoencoder...")
            self.componente_c.entrenar(verbose=self.verbose)
            self.componente_c.guardar(self.ruta_c)

        # Componente D
        self._log_sistema("Componente D: inicializando clasificador de potabilidad...")
        self.componente_d.inicializar()

        self._log_sistema("Pipeline listo.")

    # ------------------------------------------------------------------
    # 3.2  EVALUACIÓN PRINCIPAL
    # ------------------------------------------------------------------

    def evaluar(
        self,
        ph: float,
        temp: float,
        tds: float,
        od: float,
    ) -> RespuestaPipeline:
        """
        Punto de entrada para una lectura manual desde la UI.
        Retorna recomendación completa + alertas en un solo objeto.

        Parámetros
        ----------
        ph   : pH del agua cruda
        temp : Temperatura (°C)
        tds  : Sólidos Disueltos Totales (mg/L)
        od   : Oxígeno Disuelto (mg/L)
        """
        self._validar(ph, temp, tds, od)

        # ── Componente C: anomalías (independiente, no bloquea) ──────────
        anomalia: ResultadoAnomalia = self.componente_c.evaluar(ph, temp, tds, od)

        # ── Componente D: potabilidad (independiente, con imputación) ────
        # Pasamos ph y sólidos (tds). El resto serán None y se imputarán.
        potabilidad: ResultadoPotabilidad = self.componente_d.predecir(
            ph=ph, solids=tds
        )

        # ── Componente A: árbol de decisión (baseline seguro) ────────────
        rec_a: RecomendacionDosificacion = self.componente_a.recomendar(ph, temp, tds, od)

        # ── Componente B: MLP combinado con árbitro ──────────────────────
        rec_b: RecomendacionMLP = self.componente_b.recomendar_combinado(
            ph, temp, tds, od,
            rec_a.dosis_coagulante_mg_L,
            rec_a.dosis_floculante_mg_L,
        )

        respuesta = RespuestaPipeline(
            # Dosificación final (viene del B, que ya pondera A+B)
            coagulante=rec_a.coagulante,
            dosis_coagulante_mg_L=rec_b.dosis_coagulante_mg_L,
            floculante=rec_a.floculante,
            dosis_floculante_mg_L=rec_b.dosis_floculante_mg_L,
            # Trazabilidad
            fuente=rec_b.fuente,
            peso_arbol=rec_b.peso_arbol,
            peso_mlp=rec_b.peso_mlp,
            n_muestras_reales=rec_b.n_muestras_reales,
            confianza_arbol=rec_a.confianza,
            # Anomalías
            anomalia_detectada=anomalia.es_anomalia,
            nivel_alerta_anomalia=anomalia.nivel_alerta,
            variables_sospechosas=anomalia.variables_sospechosas,
            error_reconstruccion=anomalia.error_reconstruccion,
            umbral_anomalia=anomalia.umbral,
            # Alertas químicas
            alerta_ph=rec_a.alerta_ph,
            alerta_od=rec_a.alerta_od,
            mensaje_anomalia=anomalia.mensaje,
            # Potabilidad
            es_potable=potabilidad.es_potable,
            probabilidad_potable=potabilidad.probabilidad_potable,
            mensaje_potabilidad=potabilidad.mensaje,
            # Meta
            timestamp=datetime.now().isoformat(),
        )

        self._log_inferencia(ph, temp, tds, od, respuesta)
        return respuesta

    # ------------------------------------------------------------------
    # 3.3  INGESTA DE PRUEBA DE JARRAS (aprendizaje continuo)
    # ------------------------------------------------------------------

    def registrar_jarra(self, datos: DatosJarra) -> RespuestaPipeline:
        """
        Registra una prueba de jarras ingresada desde la UI.
        Alimenta el aprendizaje continuo del Componente B.
        Retorna la recomendación actualizada para las condiciones iniciales.

        El Componente C también se actualiza si el tratamiento fue exitoso,
        incorporando las condiciones iniciales como punto de operación normal.
        """
        # Predicción del árbol para las condiciones iniciales
        rec_a: RecomendacionDosificacion = self.componente_a.recomendar(
            datos.ph_inicial, datos.temp_inicial,
            datos.tds_inicial, datos.od_inicial,
        )

        # Componente B aprende del ground truth del operador
        rec_b: RecomendacionMLP = self.componente_b.procesar_jarra(
            datos,
            rec_a.dosis_coagulante_mg_L,
            rec_a.dosis_floculante_mg_L,
        )

        # Componente C se recalibra con las condiciones iniciales exitosas
        if datos.resultado_exitoso:
            X_nuevo = np.array([[
                datos.ph_inicial, datos.temp_inicial,
                datos.tds_inicial, datos.od_inicial,
            ]])
            self.componente_c.actualizar(X_nuevo)

        # Persistir estado actualizado de B y C
        self.componente_b.guardar(self.ruta_b)
        self.componente_c.guardar(self.ruta_c)

        # Retornar evaluación completa con el estado actualizado
        return self.evaluar(
            datos.ph_inicial, datos.temp_inicial,
            datos.tds_inicial, datos.od_inicial,
        )

    # ------------------------------------------------------------------
    # 3.4  VALIDACIÓN DE ENTRADA
    # ------------------------------------------------------------------

    @staticmethod
    def _validar(ph: float, temp: float, tds: float, od: float) -> None:
        valores = {"ph": ph, "temp": temp, "tds": tds, "od": od}
        errores = []
        for param, val in valores.items():
            lo, hi = SENSOR_RANGES[param]
            if not (lo <= val <= hi):
                errores.append(f"{param}={val} fuera de rango [{lo}, {hi}]")
        if errores:
            raise ValueError("Entrada inválida: " + " | ".join(errores))

    # ------------------------------------------------------------------
    # 3.5  ESTADO DEL SISTEMA
    # ------------------------------------------------------------------

    def estado(self) -> dict:
        """Retorna métricas de estado para la UI (panel de monitoreo)."""
        arbitro = self.componente_b.arbitro.estado()
        return {
            "n_muestras_reales": self.componente_b.n_muestras_reales,
            "peso_arbol":        arbitro["peso_arbol"],
            "peso_mlp":          arbitro["peso_mlp"],
            "mlp_activo":        arbitro["mlp_activo"],
            "umbral_anomalia":   self.componente_c.umbral,
        }

    # ------------------------------------------------------------------
    # 3.6  LOGGING
    # ------------------------------------------------------------------

    def _log_sistema(self, mensaje: str) -> None:
        if self.verbose:
            print(f"[Pipeline] {mensaje}")

    def _log_inferencia(
        self,
        ph: float, temp: float, tds: float, od: float,
        respuesta: RespuestaPipeline,
    ) -> None:
        """Guarda cada inferencia en un archivo jsonlines para auditoría."""
        entrada = {"ph": ph, "temp": temp, "tds": tds, "od": od}
        registro = {"entrada": entrada, **respuesta.to_dict()}
        with open(self.log_path, "a") as f:
            f.write(json.dumps(registro) + "\n")


# ---------------------------------------------------------------------------
# 4. DEMO
# ---------------------------------------------------------------------------

def _demo():
    pipeline = ClariTechPipeline(verbose=True)
    pipeline.inicializar()

    print("\n" + "=" * 65)
    print("  CLARITECH — Pipeline Unificado (Demo)")
    print("=" * 65)

    # ── Evaluaciones directas ────────────────────────────────────────────
    casos = [
        (7.2,  27.0, 350.0, 5.0,  "Condición típica Altamira"),
        (5.5,  25.0, 200.0, 6.0,  "pH ácido"),
        (9.2,  28.0, 250.0, 5.5,  "pH alcalino"),
        (7.0,  25.0, 800.0, 4.0,  "TDS alto — posible contaminación"),
        (7.0,  25.0, 300.0, 1.0,  "OD crítico"),
        (4.0,  50.0, 2800.0, 0.1, "Múltiples parámetros extremos"),
    ]

    for ph, temp, tds, od, desc in casos:
        print(f"\n{'─'*60}")
        print(f"  {desc}")
        print(f"  Entrada → pH={ph} | Temp={temp}°C | TDS={tds} | OD={od}")
        try:
            r = pipeline.evaluar(ph, temp, tds, od)
            print(r.resumen())
        except ValueError as e:
            print(f"  ❌ {e}")

    # ── Simulación de pruebas de jarras desde la UI ──────────────────────
    print(f"\n{'='*65}")
    print("  Registrando pruebas de jarras (UI → aprendizaje continuo)")
    print(f"{'='*65}")

    jarras = [
        DatosJarra(7.0, 28.0, 350.0, 5.0, 55.0, 1.8, 7.2, 27.5, 170.0, 6.2),
        DatosJarra(7.2, 27.0, 380.0, 4.8, 58.0, 2.0, 7.3, 27.0, 155.0, 6.5),
        DatosJarra(7.5, 29.0, 300.0, 5.5, 45.0, 1.5, 7.4, 28.5, 135.0, 6.8),
        DatosJarra(6.8, 26.0, 420.0, 4.5, 62.0, 2.2, 7.0, 26.0, 195.0, 5.9),
        DatosJarra(7.3, 30.0, 280.0, 6.0, 40.0, 1.6, 7.3, 29.5, 125.0, 7.0),
    ]

    for i, jarra in enumerate(jarras, 1):
        r = pipeline.registrar_jarra(jarra)
        print(f"\n  Jarra #{i} registrada:")
        print(f"  fuente={r.fuente} | peso_arbol={r.peso_arbol} | "
              f"peso_mlp={r.peso_mlp} | muestras_reales={r.n_muestras_reales}")

    print(f"\n── Estado final del sistema ───────────────────────────────")
    print(f"  {pipeline.estado()}")


if __name__ == "__main__":
    _demo()
