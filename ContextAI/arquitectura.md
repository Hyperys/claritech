# Arquitectura del Sistema Claritech

Claritech implementa una **arquitectura híbrida local de Machine Learning** basada en el paradigma de **Edge Computing**. Esto significa que tanto el procesamiento de los datos de entrada, el filtrado, la detección de anomalías, como la recomendación de dosis de químicos se ejecutan de manera 100 % local en el hardware físico de la planta, sin requerir APIs externas ni conectividad a la nube.

---

## 1. Capas del Sistema

```
┌──────────────────────────────────────────────────────────────────┐
│                   Capa de Presentación (UI)                      │
│      - Formulario de lecturas manuales (pH, Temp, TDS, OD)       │
│      - Registro de Pruebas de Jarras (Datos de calibración)      │
└─────────────────────────────────┬────────────────────────────────┘
                                  │ (JSON / dataclasses)
                                  ▼
┌──────────────────────────────────────────────────────────────────┐
│                Orquestador del Pipeline (Edge)                   │
│      - Validación física de sensores (pipeline.py)               │
│      - Gestión de logs locales para auditoría e inferencias      │
└───────┬─────────────────────────┬─────────────────────────┬──────┘
        │                         │                         │
        ▼                         ▼                         ▼
┌───────────────┐         ┌───────────────┐         ┌───────────────┐
│ Componente A  │         │ Componente B  │         │ Componente C  │
│ Árbol CART    │         │ MLP Shadow    │         │ Autoencoder   │
│ (Baseline)    │         │ (Aprendizaje) │         │ (Anomalías)   │
└───────────────┘         └───────────────┘         └───────────────┘

┌──────────────────────────────────────────────────────────────────┐
│ Componente D (independiente del pipeline de dosificación)        │
│ MLP Clasificador de Potabilidad  (sklearn, joblib, Edge-ready)   │
│ Dataset: water_potability.csv - 3,276 registros, 9 parámetros    │
└──────────────────────────────────────────────────────────────────┘
```

---

## 2. Componentes de Machine Learning

El sistema se fundamenta en **cuatro componentes** con roles complementarios y altamente diferenciados:

### Componente A: Agente Reactivo Baseline (CART)
* **Tecnología:** `scikit-learn` (`DecisionTreeClassifier` y `DecisionTreeRegressor`).
* **Propósito:** Actúa como red de seguridad y garante de explicabilidad.
* **Detalle:** Utiliza cuatro árboles CART independientes (clasificador de tipo de coagulante, clasificador de tipo de floculante, regresor de dosis de coagulante y regresor de dosis de floculante). Es entrenado inicialmente con tablas de dosificación química estándar. Siempre genera una dosis segura y rastreable bajo cualquier condición física que no sea rechazada por la validación de entrada.

### Componente B: Aprendizaje Continuo (Multi-Layer Perceptron en Shadow Mode)
* **Tecnología:** `sklearn.neural_network.MLPRegressor` (`SGD` + `partial_fit` para aprendizaje online).
* **Propósito:** Adaptar el sistema a la realidad operativa e histórica de la planta física.
* **Modo Sombra (Shadow Mode) y Árbitro:**
  - El MLP corre en segundo plano y realiza predicciones simultáneas a las del árbol.
  - La clase `Arbitro` mantiene un buffer (`deque` de tamaño 20) de las últimas predicciones vs. la realidad ingresada por el operador (Pruebas de Jarras).
  - El árbitro evalúa constantemente el Error Absoluto Medio (MAE) de ambos modelos.
  - El peso final se distribuye dinámicamente (`peso_arbol` y `peso_mlp`). A medida que el MLP demuestra tener un error significativamente menor que el árbol de decisión estático, gana peso en la toma de decisiones, llegando a tomar el control principal de la dosis.

### Componente C: Detector de Anomalías (Autoencoders)
* **Tecnología:** `PyTorch` (Red neuronal feed-forward simétrica `4 -> 8 -> 2 -> 8 -> 4` con activación `Sigmoid` al final).
* **Propósito:** Identificar combinaciones atípicas de los parámetros del agua cruda antes del proceso de dosificación.
* **Detalle:** Intenta reconstruir el vector de entrada. Si el error cuadrático medio (MSE) de reconstrucción de los 4 sensores supera un umbral calibrado (percentil 95 de los datos de calibración), se marca el estado como anomalía ("advertencia" o "crítico"). Permite aislar qué variable específica provocó la alerta analizando el error por dimensión.

### Componente D: Clasificador de Potabilidad (MLP Supervisado)
* **Tecnologia:** `sklearn.neural_network.MLPClassifier` (Adam, arquitectura `128 -> 64 -> 32`, ReLU).
* **Proposito:** Determinar si el agua es apta para el consumo humano como capa de validacion de calidad final, completamente independiente del pipeline de dosificacion.
* **Dataset:** `water_potability.csv` — 3,276 registros con 9 parametros fisicoquimicos (pH, Dureza, TDS, Cloraminas, Sulfatos, Conductividad, Carbono Organico, Trihalometanos, Turbidez) y etiqueta binaria `Potability` (0/1).
* **Pipeline de Preprocesamiento:**
  1. **Imputacion por Mediana** (`SimpleImputer`): Rellena los valores nulos presentes en `ph` (491 nulos), `Sulfate` (781 nulos) y `Trihalomethanes` (162 nulos) con la mediana del conjunto de entrenamiento.
  2. **Estandarizacion** (`StandardScaler`): Normaliza todas las caracteristicas para garantizar la convergencia optima de la red.
  3. **Sobremuestreo de la clase minoritaria** (numpy): Genera replicas aleatorias de la clase Potable hasta alcanzar una proporcion 1:1 con No Potable (2620 -> 3196 muestras), compensando el desbalance inherente del dataset (61% No Potable / 39% Potable).
* **Artefacto generado:** `claritech_componente_d.joblib` (incluye el imputador, el escalador y el modelo MLP en un solo archivo).

---

## 3. Serialización y Persistencia en Disco

Para operar en entornos locales de forma aislada, el sistema persiste su estado y pesos en los siguientes archivos dentro del directorio de ejecución:

1. `claritech_componente_a.joblib`: Modelos serializados de los arboles de decision CART.
2. `claritech_componente_b.joblib`: Estado del MLP, su escalador estandar (`StandardScaler`) e historial/pesos del Arbitro.
3. `claritech_componente_c.pt`: Pesos de la red neuronal PyTorch del Autoencoder.
4. `claritech_componente_c_scaler.json`: Parametros del MinMaxScaler local (Min/Max por dimension) guardado en formato JSON para eliminar dependencias externas durante la normalizacion elemental.
5. `claritech_componente_c_umbral.json`: Umbral de error calibrado para activar las alertas de anomalias.
6. `claritech_componente_d.joblib`: Paquete del Componente D que incluye el `SimpleImputer` (medianas), el `StandardScaler` y el `MLPClassifier` entrenado para la clasificacion de potabilidad.
