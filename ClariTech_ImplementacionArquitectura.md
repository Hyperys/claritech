# Claritech — Referencia Técnica de Implementación (Componentes A, B, C)

> Este documento describe el estado **actual** del código Python de los tres
> modelos de ML. Complementa `ArquitecturaClaritech.md` (contexto y decisiones
> de diseño) y debe leerse junto con los archivos `.py` listados abajo.

---

## Archivos del proyecto

| Archivo | Componente | Descripción |
|---|---|---|
| `componente_a_arbol_decision.py` | A | Árbol de decisión CART — agente baseline |
| `componente_b_mlp_shadow.py` | B | MLP en shadow mode + árbitro de pesos |
| `componente_c_autoencoder.py` | C | Autoencoder para detección de anomalías |

### Artefactos generados en disco (Edge)
```
claritech_componente_a.joblib          ← modelos CART serializados
claritech_componente_b.joblib          ← MLP + scaler + estado árbitro
claritech_componente_c.pt              ← pesos PyTorch del autoencoder
claritech_componente_c_scaler.json     ← rangos MinMax del autoencoder
claritech_componente_c_umbral.json     ← umbral de anomalía calibrado (p95)
```

---

## Vector de entrada compartido

Los tres componentes reciben **exactamente las mismas 4 variables**:

```python
[pH: float, temp: float, tds: float, od: float]
# pH   → 0.0 – 14.0
# temp → 0.0 – 50.0  °C
# tds  → 0.0 – 3000.0 mg/L
# od   → 0.0 – 20.0  mg/L
```

En la fase actual **los valores llegan desde la UI manualmente** (pruebas de
jarras). La integración con sensores físicos es trabajo futuro.

---

## Componente A — `AgenteReactivoBaseline`

**Archivo:** `componente_a_arbol_decision.py`  
**Tecnología:** `scikit-learn` DecisionTreeClassifier + DecisionTreeRegressor  
**Rol:** Fallback siempre disponible. Nunca calla, siempre da una respuesta segura.

### Modelos internos (4 árboles CART)

| Objeto | Tipo sklearn | Salida |
|---|---|---|
| `clf_coag` | Classifier | índice → `COAGULANTES` list |
| `clf_floc` | Classifier | índice → `FLOCULANTES` list |
| `reg_coag` | Regressor | dosis coagulante (mg/L) |
| `reg_floc` | Regressor | dosis floculante (mg/L) |

### Etiquetas de salida

```python
COAGULANTES = ["PAC", "Sulfato_Aluminio", "Cloruro_Ferrico", "PAC_Aeracion"]
FLOCULANTES = ["PAM_anionico", "PAM_cationico", "PAM"]
```

### Flujo de inferencia

```
UI  →  recomendar(ph, temp, tds, od)
         │
         ├─ _validar_vector()          # rechaza lecturas físicamente imposibles
         ├─ clf_coag.predict()         # tipo de coagulante
         ├─ clf_floc.predict()         # tipo de floculante
         ├─ reg_coag.predict()         # dosis coagulante → clamp [10, 80] mg/L
         ├─ reg_floc.predict()         # dosis floculante → clamp [0.1, 10] mg/L
         └─ _generar_alertas()         # reglas duras independientes del árbol
              │  pH > 8.5 → alerta H₂SO₄
              │  pH < 6.5 → alerta NaOH
              └─ OD < 2.0 → alerta aireación forzada
         │
         └─ RecomendacionDosificacion (dataclass)
```

### Dataclass de retorno

```python
@dataclass
class RecomendacionDosificacion:
    coagulante: str
    dosis_coagulante_mg_L: float
    floculante: str
    dosis_floculante_mg_L: float
    alerta_ph: Optional[str]
    alerta_od: Optional[str]
    fuente: str          # siempre "arbol_decision"
    confianza: str       # "alta" | "media" | "baja"
```

### Métodos clave

```python
agente = AgenteReactivoBaseline()
agente.entrenar()                          # usa datos sintéticos de tabla
agente.entrenar(X, y_coag, y_floc, ...)   # o datos reales
rec = agente.recomendar(ph, temp, tds, od)
agente.guardar("claritech_componente_a.joblib")
agente.cargar("claritech_componente_a.joblib")
agente.exportar_reglas()                   # texto legible para operadores
```

---

## Componente B — `MLPShadowMode`

**Archivo:** `componente_b_mlp_shadow.py`  
**Tecnología:** `sklearn.neural_network.MLPRegressor` (SGD + `partial_fit`)  
**Rol:** Aprender de los datos reales de la planta y ganar peso progresivo en
la recomendación final conforme demuestra más precisión que el árbol.

### Clases internas

#### `MLPShadowMode` — modelo principal

Arquitectura MLP: `4 → 16 → 8 → 2`  
Salidas: `[dosis_coagulante, dosis_floculante]`  
Normalización: `StandardScaler` (ajustado con datos teóricos, reutilizado en partial_fit)

#### `Arbitro` — gestor de pesos

Mantiene una ventana deslizante (`deque`, maxlen=20) de predicciones vs. ground
truth. Compara el MAE acumulado de árbol y MLP y ajusta `peso_mlp ∈ [0.0, 1.0]`
en incrementos de ±0.1 cuando la mejora relativa supera el 10 %.

```python
# Pesos iniciales
peso_arbol = 1.0   # árbol tiene control total al arrancar
peso_mlp   = 0.0   # MLP en shadow puro hasta demostrar precisión
```

#### `DatosJarra` — contrato con la UI

```python
@dataclass
class DatosJarra:
    # Condición inicial (agua cruda)
    ph_inicial: float
    temp_inicial: float
    tds_inicial: float
    od_inicial: float
    # Lo que el operador aplicó
    dosis_coag_aplicada: float   # ground truth coagulante
    dosis_floc_aplicada: float   # ground truth floculante
    # Resultado post-tratamiento
    ph_final: float
    temp_final: float
    tds_final: float
    od_final: float
    resultado_exitoso: bool = True   # False → jarra ignorada por el modelo
    notas: str = ""
```

### Flujo de inferencia

```
UI  →  procesar_jarra(datos: DatosJarra, pred_arbol_coag, pred_arbol_floc)
         │
         ├─ Verificar resultado_exitoso (si False → skip aprendizaje)
         ├─ predecir(ph, temp, tds, od)          # shadow: MLP corre en paralelo
         ├─ arbitro.registrar(RegistroPrediccion) # guarda pred_arbol, pred_mlp, GT
         ├─ buffer_jarras.append(datos)
         │
         ├─ [si buffer >= 5 muestras]
         │    └─ _partial_fit_batch()             # reentrenamiento incremental
         │         └─ modelo.partial_fit() x10 mini-epochs
         │
         └─ recomendar_combinado()
              │  coag_final = peso_arbol * pred_arbol + peso_mlp * pred_mlp
              │  floc_final = peso_arbol * pred_arbol + peso_mlp * pred_mlp
              │  clamp [10,80] coag / [0.1,10] floc
              └─ RecomendacionMLP (dataclass)
```

### Dataclass de retorno

```python
@dataclass
class RecomendacionMLP:
    dosis_coagulante_mg_L: float
    dosis_floculante_mg_L: float
    fuente: str          # "arbol" | "mlp" | "combinado"
    peso_arbol: float
    peso_mlp: float
    n_muestras_reales: int
    mae_arbol_actual: Optional[float]
    mae_mlp_actual: Optional[float]
```

### Métodos clave

```python
mlp = MLPShadowMode()
mlp.inicializar(epochs_iniciales=200)             # warm start con datos teóricos
pred_c, pred_f = mlp.predecir(ph, temp, tds, od) # inferencia raw del MLP
rec = mlp.procesar_jarra(datos_jarra, arbol_c, arbol_f)  # punto de entrada UI
rec = mlp.recomendar_combinado(ph, temp, tds, od, arbol_c, arbol_f)
mlp.guardar() / mlp.cargar()
```

---

## Componente C — `DetectorAnomalias`

**Archivo:** `componente_c_autoencoder.py`  
**Tecnología:** PyTorch — Autoencoder feed-forward simétrico  
**Rol:** Monitorear si la combinación fisicoquímica del agua es atípica **antes**
de que el sistema dosifique. Corre en paralelo, no bloquea el pipeline.

### Arquitectura del Autoencoder

```
Encoder: Linear(4→8, ReLU) → Linear(8→2, ReLU)    ← cuello de botella
Decoder: Linear(2→8, ReLU) → Linear(8→4, Sigmoid)  ← reconstrucción [0,1]
```

Entrada normalizada con `MinMaxScalerEdge` (implementación JSON-serializable,
sin dependencia de sklearn).

### Mecánica de detección

```
evaluar(ph, temp, tds, od)
  │
  ├─ Normalizar con MinMaxScalerEdge
  ├─ Pasar por Autoencoder → x_reconstruido
  ├─ error = MSE(x_original, x_reconstruido)   # por muestra
  ├─ ratio = error / umbral
  │
  ├─ ratio < 1.0  → nivel = "normal"
  ├─ ratio < 2.0  → nivel = "advertencia"
  └─ ratio >= 2.0 → nivel = "critico"
```

**Umbral:** percentil 95 de los errores del set de calibración (datos normales).  
Se recalibra automáticamente cuando el operador ingresa lecturas nuevas vía
`actualizar()`.

### Variables sospechosas

El sistema identifica **qué variable específica** sorprendió al modelo
calculando el error de reconstrucción por dimensión y marcando las que superan
`mean + 1*std` del vector de error.

### Dataclass de retorno

```python
@dataclass
class ResultadoAnomalia:
    es_anomalia: bool
    error_reconstruccion: float
    umbral: float
    nivel_alerta: str              # "normal" | "advertencia" | "critico"
    variables_sospechosas: list[str]   # ej. ["pH", "TDS"]
    mensaje: Optional[str]
    timestamp: str
```

### Métodos clave

```python
detector = DetectorAnomalias(epochs=300)
detector.entrenar(X_normal=None)      # None → usa datos sintéticos de rangos normales
resultado = detector.evaluar(ph, temp, tds, od)
detector.actualizar(X_nuevos)         # re-entrena parcialmente con datos reales exitosos
detector.guardar() / detector.cargar()
```

---

## Flujo integrado entre componentes

```
UI ingresa [pH, Temp, TDS, OD]
        │
        ├──► Componente C: DetectorAnomalias.evaluar()
        │         └─ Si es_anomalia → mostrar alerta al operador
        │            (no bloquea la dosificación, es aviso)
        │
        ├──► Componente A: AgenteReactivoBaseline.recomendar()
        │         └─ RecomendacionDosificacion (siempre disponible)
        │
        └──► Componente B: MLPShadowMode.recomendar_combinado()
                  └─ Recibe pred del Árbol + calcula su propia pred
                     └─ Árbitro pondera → RecomendacionMLP (fuente final)

Salida hacia UI:
  - dosis_coagulante_mg_L  (número final a mostrar)
  - dosis_floculante_mg_L
  - coagulante (tipo)
  - floculante (tipo)
  - alertas de pH / OD
  - nivel_alerta anomalía
  - fuente: "arbol" | "combinado"
  - pesos actuales del árbitro (para transparencia)
```

---

## Pendiente (próximo paso)

- `pipeline.py` — orquestador que recibe datos de UI y coordina A + B + C
  en una sola llamada, retornando respuesta unificada.
