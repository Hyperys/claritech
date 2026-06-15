"""
Claritech - Componente D: Clasificador de Potabilidad del Agua
==============================================================
Clase wrapper para realizar la predicción de potabilidad localmente (Edge).
Carga el modelo serializado (imputador, scaler y MLPClassifier) y ofrece
un método robusto de inferencia que soporta valores faltantes.
"""

import os
import joblib
import numpy as np
from dataclasses import dataclass
from typing import Optional
from datetime import datetime

# Ruta del modelo por defecto en la raíz
MODEL_PATH = "claritech_componente_d.joblib"

@dataclass
class ResultadoPotabilidad:
    es_potable: bool
    probabilidad_potable: float
    probabilidad_no_potable: float
    mensaje: str
    timestamp: str

    def to_dict(self) -> dict:
        return {
            "es_potable": self.es_potable,
            "probabilidad_potable": round(self.probabilidad_potable, 4),
            "probabilidad_no_potable": round(self.probabilidad_no_potable, 4),
            "mensaje": self.mensaje,
            "timestamp": self.timestamp
        }


class ClasificadorPotabilidad:
    """
    Componente D de Claritech.
    Encapsula el preprocesamiento e inferencia de la red neuronal de potabilidad.
    """

    def __init__(self, ruta_modelo: str = MODEL_PATH):
        self.ruta_modelo = ruta_modelo
        self.imputer = None
        self.scaler = None
        self.modelo = None
        self._inicializado = False

    def inicializar(self) -> None:
        """
        Carga el modelo y preprocesadores desde el archivo joblib.
        Si no existe, intenta entrenarlo en caliente ejecutando el script.
        """
        if not os.path.exists(self.ruta_modelo):
            print(f"[ComponenteD] Modelo no encontrado en {self.ruta_modelo}. Intentando entrenar...")
            try:
                from potabilidad_entrenamiento import entrenar_potabilidad
                entrenar_potabilidad()
            except ImportError:
                raise FileNotFoundError(
                    f"No se encontró el archivo del modelo en {self.ruta_modelo} "
                    f"ni se pudo importar el script de entrenamiento."
                )

        # Cargar payload
        payload = joblib.load(self.ruta_modelo)
        self.imputer = payload["imputer"]
        self.scaler = payload["scaler"]
        self.modelo = payload["model"]
        self._inicializado = True
        print(f"[ComponenteD] Modelo cargado con éxito. Exactitud de calibración: {payload.get('accuracy', 0.0) * 100:.2f}%")

    def predecir(
        self,
        ph: Optional[float] = None,
        hardness: Optional[float] = None,
        solids: Optional[float] = None,
        chloramines: Optional[float] = None,
        sulfate: Optional[float] = None,
        conductivity: Optional[float] = None,
        organic_carbon: Optional[float] = None,
        trihalomethanes: Optional[float] = None,
        turbidity: Optional[float] = None
    ) -> ResultadoPotabilidad:
        """
        Realiza la predicción de potabilidad basada en 9 características.
        Soporta valores omitidos (None), los cuales se imputan con la mediana histórica.
        """
        if not self._inicializado:
            self.inicializar()

        # 1. Crear vector crudo (convertir None a np.nan para que actúe el imputador)
        vector_crudo = np.array([[
            ph if ph is not None else np.nan,
            hardness if hardness is not None else np.nan,
            solids if solids is not None else np.nan,
            chloramines if chloramines is not None else np.nan,
            sulfate if sulfate is not None else np.nan,
            conductivity if conductivity is not None else np.nan,
            organic_carbon if organic_carbon is not None else np.nan,
            trihalomethanes if trihalomethanes is not None else np.nan,
            turbidity if turbidity is not None else np.nan
        ]], dtype=float)

        # 2. Imputar nulos utilizando las medianas del set de entrenamiento
        vector_imputado = self.imputer.transform(vector_crudo)

        # 3. Escalar características
        vector_scaled = self.scaler.transform(vector_imputado)

        # 4. Inferencia del MLP (red neuronal)
        clase = int(self.modelo.predict(vector_scaled)[0])
        probas = self.modelo.predict_proba(vector_scaled)[0]
        
        prob_potable = float(probas[1])
        prob_no_potable = float(probas[0])
        es_potable = (clase == 1)

        # 5. Generar mensaje descriptivo
        estado_str = "APTA (Potable)" if es_potable else "NO APTA (No Potable)"
        detalles_nulos = [
            name for name, val in zip(
                ["pH", "Dureza", "TDS", "Cloraminas", "Sulfatos", "Conductividad", "C_Orgánico", "Trihalometanos", "Turbidez"],
                [ph, hardness, solids, chloramines, sulfate, conductivity, organic_carbon, trihalomethanes, turbidity]
            ) if val is None
        ]

        if detalles_nulos:
            msg = (
                f"El agua se clasifica como {estado_str} con confianza del {prob_potable*100:.2f}% "
                f"(Se imputaron los valores faltantes para: {', '.join(detalles_nulos)})."
            )
        else:
            msg = f"El agua se clasifica como {estado_str} con confianza del {prob_potable*100:.2f}%."

        return ResultadoPotabilidad(
            es_potable=es_potable,
            probabilidad_potable=prob_potable,
            probabilidad_no_potable=prob_no_potable,
            mensaje=msg,
            timestamp=datetime.now().isoformat()
        )


# Demo de ejecución rápida
if __name__ == "__main__":
    print("\n" + "=" * 65)
    print("  CLARITECH — Demo del Componente D (Potabilidad)")
    print("=" * 65)

    clasificador = ClasificadorPotabilidad()
    clasificador.inicializar()

    # Casos de prueba
    casos = [
        # Caso 1: Valores balanceados y normales (potable teórico en Kaggle)
        {
            "desc": "Agua balanceada (potable)",
            "params": {"ph": 7.2, "hardness": 200.0, "solids": 20000.0, "chloramines": 7.0, "sulfate": 330.0, "conductivity": 400.0, "organic_carbon": 14.0, "trihalomethanes": 65.0, "turbidity": 4.0}
        },
        # Caso 2: Agua con parámetros muy extremos
        {
            "desc": "Agua con sólidos y dureza extremos (no potable)",
            "params": {"ph": 11.0, "hardness": 310.0, "solids": 55000.0, "chloramines": 2.0, "sulfate": 450.0, "conductivity": 700.0, "organic_carbon": 24.0, "trihalomethanes": 110.0, "turbidity": 6.2}
        },
        # Caso 3: Entrada con múltiples sensores dañados o ausentes (imputación dinámica)
        {
            "desc": "Faltan sensores de Sulfato y Trihalometanos (mediana en acción)",
            "params": {"ph": 7.0, "hardness": 195.0, "solids": 21000.0, "chloramines": 7.1, "sulfate": None, "conductivity": 425.0, "organic_carbon": 14.2, "trihalomethanes": None, "turbidity": 3.9}
        }
    ]

    for i, c in enumerate(casos, 1):
        print(f"\nCaso #{i}: {c['desc']}")
        print(f"Parámetros: { {k: v for k, v in c['params'].items() if v is not None} }")
        res = clasificador.predecir(**c["params"])
        print(f"Resultado -> Potable: {res.es_potable} | Probabilidad Potable: {res.probabilidad_potable * 100:.2f}%")
        print(f"Mensaje   -> {res.mensaje}")
