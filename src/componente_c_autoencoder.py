"""
Claritech - Componente C: Detección de Anomalías (Autoencoder)
===============================================================
Autoencoder feed-forward entrenado sobre el vector [pH, Temp, TDS, OD].
Opera en paralelo al pipeline de dosificación — no lo bloquea.

Lógica:
  1. Aprende a reconstruir el vector de condiciones "normales".
  2. En inferencia, mide el error de reconstrucción (MSE).
  3. Si MSE > umbral (percentil 95 del set de calibración), dispara alerta.

Restricciones: 100 % local (Edge), PyTorch CPU, sin APIs externas.
"""

import numpy as np
import json
import os
import torch
import torch.nn as nn
from dataclasses import dataclass
from typing import Optional
from datetime import datetime

# ---------------------------------------------------------------------------
# 1. CONSTANTES
# ---------------------------------------------------------------------------

MODEL_PATH     = "claritech_componente_c.pt"
SCALER_PATH    = "claritech_componente_c_scaler.json"
UMBRAL_PATH    = "claritech_componente_c_umbral.json"

# Percentil para definir el umbral de anomalía durante calibración
PERCENTIL_UMBRAL = 95

# Rangos normales de operación (zona sur Tamaulipas)
# Usados para generar datos sintéticos de entrenamiento inicial
RANGOS_NORMALES = {
    # param: (min, max)
    "ph":   (6.5,  8.5),
    "temp": (18.0, 35.0),
    "tds":  (100.0, 500.0),
    "od":   (2.0,  9.0),
}

# ---------------------------------------------------------------------------
# 2. NORMALIZACIÓN MANUAL (MinMax) — sin dependencias extra
# ---------------------------------------------------------------------------

class MinMaxScalerEdge:
    """
    Scaler MinMax serializable a JSON.
    Evita dependencia de sklearn en el módulo de anomalías.
    """
    def __init__(self):
        self.min_ = None
        self.max_ = None

    def fit(self, X: np.ndarray) -> "MinMaxScalerEdge":
        self.min_ = X.min(axis=0)
        self.max_ = X.max(axis=0)
        return self

    def transform(self, X: np.ndarray) -> np.ndarray:
        rng = self.max_ - self.min_
        rng[rng == 0] = 1  # evita división por cero
        return (X - self.min_) / rng

    def fit_transform(self, X: np.ndarray) -> np.ndarray:
        return self.fit(X).transform(X)

    def guardar(self, ruta: str) -> None:
        with open(ruta, "w") as f:
            json.dump({"min": self.min_.tolist(), "max": self.max_.tolist()}, f)

    def cargar(self, ruta: str) -> None:
        with open(ruta) as f:
            d = json.load(f)
        self.min_ = np.array(d["min"])
        self.max_ = np.array(d["max"])


# ---------------------------------------------------------------------------
# 3. ARQUITECTURA DEL AUTOENCODER
# ---------------------------------------------------------------------------

class Autoencoder(nn.Module):
    """
    Autoencoder simétrico con cuello de botella de 2 neuronas.
    Entrada/salida: 4 variables (pH, Temp, TDS, OD) normalizadas [0,1].

    Encoder: 4 → 8 → 2
    Decoder: 2 → 8 → 4
    """

    def __init__(self):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(4, 8),
            nn.ReLU(),
            nn.Linear(8, 2),
            nn.ReLU(),
        )
        self.decoder = nn.Sequential(
            nn.Linear(2, 8),
            nn.ReLU(),
            nn.Linear(8, 4),
            nn.Sigmoid(),  # salida en [0,1] — datos normalizados
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.decoder(self.encoder(x))

    def error_reconstruccion(self, x: torch.Tensor) -> torch.Tensor:
        """Retorna MSE por muestra (sin reducción batch)."""
        x_rec = self.forward(x)
        return ((x - x_rec) ** 2).mean(dim=1)


# ---------------------------------------------------------------------------
# 4. DATOS SINTÉTICOS DE CALIBRACIÓN
# ---------------------------------------------------------------------------

def _generar_datos_normales(n: int = 500, seed: int = 42) -> np.ndarray:
    """
    Genera muestras sintéticas dentro de los rangos normales de operación.
    Son los datos de "condición saludable" para entrenar el autoencoder.
    """
    rng = np.random.default_rng(seed)
    datos = np.column_stack([
        rng.uniform(*RANGOS_NORMALES["ph"],   n),
        rng.uniform(*RANGOS_NORMALES["temp"], n),
        rng.uniform(*RANGOS_NORMALES["tds"],  n),
        rng.uniform(*RANGOS_NORMALES["od"],   n),
    ])
    return datos


# ---------------------------------------------------------------------------
# 5. DATACLASS DE RESULTADO
# ---------------------------------------------------------------------------

@dataclass
class ResultadoAnomalia:
    es_anomalia: bool
    error_reconstruccion: float
    umbral: float
    nivel_alerta: str           # "normal" | "advertencia" | "critico"
    variables_sospechosas: list[str]
    mensaje: Optional[str]
    timestamp: str

    def to_dict(self) -> dict:
        return {
            "es_anomalia": self.es_anomalia,
            "error_reconstruccion": round(self.error_reconstruccion, 6),
            "umbral": round(self.umbral, 6),
            "nivel_alerta": self.nivel_alerta,
            "variables_sospechosas": self.variables_sospechosas,
            "mensaje": self.mensaje,
            "timestamp": self.timestamp,
        }


# ---------------------------------------------------------------------------
# 6. CLASE PRINCIPAL: DETECTOR DE ANOMALÍAS
# ---------------------------------------------------------------------------

class DetectorAnomalias:
    """
    Componente C de Claritech.

    Uso típico:
        detector = DetectorAnomalias()
        detector.entrenar()          # calibración con datos normales
        resultado = detector.evaluar(ph, temp, tds, od)
    """

    def __init__(self, lr: float = 1e-3, epochs: int = 300):
        self.lr     = lr
        self.epochs = epochs

        self.modelo  = Autoencoder()
        self.scaler  = MinMaxScalerEdge()
        self.umbral  = None      # float, se fija en calibración
        self._listo  = False

    # ------------------------------------------------------------------
    # 6.1  ENTRENAMIENTO + CALIBRACIÓN DE UMBRAL
    # ------------------------------------------------------------------

    def entrenar(self, X_normal: Optional[np.ndarray] = None,
                 verbose: bool = True) -> None:
        """
        Entrena el autoencoder sobre datos de condición normal.
        Si X_normal es None, usa el dataset sintético generado.
        Al final, calibra el umbral de anomalía (percentil 95).
        """
        if X_normal is None:
            X_normal = _generar_datos_normales()

        # Normalizar
        X_scaled = self.scaler.fit_transform(X_normal).astype(np.float32)
        X_tensor = torch.tensor(X_scaled)

        # Entrenamiento
        optimizer = torch.optim.Adam(self.modelo.parameters(), lr=self.lr)
        criterion = nn.MSELoss()

        self.modelo.train()
        for epoch in range(self.epochs):
            optimizer.zero_grad()
            x_rec = self.modelo(X_tensor)
            loss  = criterion(x_rec, X_tensor)
            loss.backward()
            optimizer.step()

            if verbose and (epoch + 1) % 50 == 0:
                print(f"  [Epoch {epoch+1:>3}/{self.epochs}] Loss: {loss.item():.6f}")

        # Calibrar umbral con errores del set de entrenamiento
        self.modelo.eval()
        with torch.no_grad():
            errores = self.modelo.error_reconstruccion(X_tensor).numpy()

        self.umbral = float(np.percentile(errores, PERCENTIL_UMBRAL))
        self._listo = True

        print(f"\n[ComponenteC] Entrenamiento completo.")
        print(f"[ComponenteC] Umbral de anomalía (p{PERCENTIL_UMBRAL}): {self.umbral:.6f}")

    # ------------------------------------------------------------------
    # 6.2  ACTUALIZACIÓN INCREMENTAL (nuevos datos reales del operador)
    # ------------------------------------------------------------------

    def actualizar(self, X_nuevos: np.ndarray, epochs: int = 50) -> None:
        """
        Re-entrena parcialmente con nuevas muestras validadas como normales
        (por ejemplo, lecturas post-tratamiento exitosas ingresadas desde la UI).
        No resetea el modelo — continúa desde el estado actual.
        """
        if not self._listo:
            raise RuntimeError("Entrena el modelo antes de actualizar.")

        X_scaled = self.scaler.transform(X_nuevos).astype(np.float32)
        X_tensor = torch.tensor(X_scaled)

        optimizer = torch.optim.Adam(self.modelo.parameters(), lr=self.lr * 0.1)
        criterion = nn.MSELoss()

        self.modelo.train()
        for _ in range(epochs):
            optimizer.zero_grad()
            loss = criterion(self.modelo(X_tensor), X_tensor)
            loss.backward()
            optimizer.step()

        # Recalibrar umbral incluyendo nuevas muestras
        self.modelo.eval()
        with torch.no_grad():
            errores = self.modelo.error_reconstruccion(X_tensor).numpy()
        self.umbral = float(np.percentile(
            np.append(self.umbral, errores), PERCENTIL_UMBRAL
        ))
        print(f"[ComponenteC] Umbral recalibrado → {self.umbral:.6f}")

    # ------------------------------------------------------------------
    # 6.3  INFERENCIA
    # ------------------------------------------------------------------

    def evaluar(self, ph: float, temp: float, tds: float,
                od: float) -> ResultadoAnomalia:
        """
        Evalúa si el vector de entrada es anómalo.

        Retorna ResultadoAnomalia con nivel de alerta y variables sospechosas.
        """
        if not self._listo:
            raise RuntimeError("El detector no está entrenado.")

        x_raw    = np.array([[ph, temp, tds, od]], dtype=np.float32)
        x_scaled = self.scaler.transform(x_raw).astype(np.float32)
        x_tensor = torch.tensor(x_scaled)

        self.modelo.eval()
        with torch.no_grad():
            x_rec    = self.modelo(x_tensor)
            error    = self.modelo.error_reconstruccion(x_tensor).item()
            # Error por variable para identificar cuál "sorprendió" más al modelo
            err_var  = ((x_tensor - x_rec) ** 2).squeeze().numpy()

        es_anomalia = error > self.umbral
        ratio       = error / self.umbral if self.umbral > 0 else 0

        # Nivel de alerta por ratio
        if ratio < 1.0:
            nivel = "normal"
        elif ratio < 2.0:
            nivel = "advertencia"
        else:
            nivel = "critico"

        # Variables sospechosas: aquellas con error > media + 1 std
        nombres = ["pH", "Temp", "TDS", "OD"]
        umbral_var = err_var.mean() + err_var.std()
        sospechosas = [nombres[i] for i, e in enumerate(err_var) if e > umbral_var]

        mensaje = None
        if es_anomalia:
            vars_str = ", ".join(sospechosas) if sospechosas else "combinación global"
            mensaje = (
                f"⚠️ Combinación fisicoquímica atípica detectada "
                f"(error={error:.4f}, umbral={self.umbral:.4f}). "
                f"Variables sospechosas: {vars_str}. "
                f"Revisar manualmente antes de dosificar."
            )

        return ResultadoAnomalia(
            es_anomalia=es_anomalia,
            error_reconstruccion=error,
            umbral=self.umbral,
            nivel_alerta=nivel,
            variables_sospechosas=sospechosas,
            mensaje=mensaje,
            timestamp=datetime.now().isoformat(),
        )

    # ------------------------------------------------------------------
    # 6.4  PERSISTENCIA
    # ------------------------------------------------------------------

    def guardar(self, modelo_path: str = MODEL_PATH,
                scaler_path: str = SCALER_PATH,
                umbral_path: str = UMBRAL_PATH) -> None:
        torch.save(self.modelo.state_dict(), modelo_path)
        self.scaler.guardar(scaler_path)
        with open(umbral_path, "w") as f:
            json.dump({"umbral": self.umbral, "percentil": PERCENTIL_UMBRAL}, f)
        print(f"[ComponenteC] Guardado → {modelo_path}, {scaler_path}, {umbral_path}")

    def cargar(self, modelo_path: str = MODEL_PATH,
               scaler_path: str = SCALER_PATH,
               umbral_path: str = UMBRAL_PATH) -> None:
        self.modelo.load_state_dict(torch.load(modelo_path, weights_only=True))
        self.modelo.eval()
        self.scaler.cargar(scaler_path)
        with open(umbral_path) as f:
            d = json.load(f)
        self.umbral = d["umbral"]
        self._listo = True
        print(f"[ComponenteC] Cargado desde disco. Umbral={self.umbral:.6f}")


# ---------------------------------------------------------------------------
# 7. DEMO
# ---------------------------------------------------------------------------

def _demo():
    detector = DetectorAnomalias(epochs=300)
    print("── Entrenamiento ──────────────────────────────────────────")
    detector.entrenar(verbose=True)

    casos = [
        # (ph,   temp,  tds,    od,    descripcion)
        (7.2,  27.0,  300.0,  6.0,   "Condición normal típica"),
        (7.5,  28.0,  400.0,  5.5,   "Normal con TDS medio-alto"),
        (4.0,  25.0,  200.0,  6.0,   "pH extremadamente ácido"),
        (7.0,  25.0,  2500.0, 5.0,   "TDS muy alto — posible contaminación"),
        (7.0,  25.0,  300.0,  0.3,   "OD casi cero — anoxia"),
        (11.0, 45.0,  1800.0, 0.1,   "Múltiples parámetros fuera de rango"),
        (6.8,  20.0,  150.0,  8.5,   "Agua muy limpia y fría — inusual pero posible"),
    ]

    print("\n── Inferencia ─────────────────────────────────────────────")
    for ph, temp, tds, od, desc in casos:
        res = detector.evaluar(ph, temp, tds, od)
        r   = res.to_dict()
        estado = "🔴 ANOMALÍA" if r["es_anomalia"] else "🟢 Normal  "
        print(f"\n  {estado} | {desc}")
        print(f"           Error={r['error_reconstruccion']:.5f} | "
              f"Umbral={r['umbral']:.5f} | Nivel={r['nivel_alerta']}")
        if r["variables_sospechosas"]:
            print(f"           Vars sospechosas: {r['variables_sospechosas']}")
        if r["mensaje"]:
            print(f"           {r['mensaje']}")

    detector.guardar()


if __name__ == "__main__":
    _demo()
