# Diagrama del Proceso Completo de Claritech

Este documento describe de forma gráfica y secuencial el flujo de datos que sigue Claritech, desde que los sensores capturan los datos fisicoquímicos hasta que se genera la dosificación recomendada y se retroalimenta el sistema con pruebas de jarras.

---

## 1. Diagrama de Flujo (Mermaid)

El siguiente diagrama detalla la orquestación de `pipeline.py` y la interacción con los tres componentes de Machine Learning:

```mermaid
graph TD
    %% Entradas
    UI[Lecturas Sensores / UI: pH, Temp, TDS, OD] -->|Entrada del Pipeline| PL[pipeline.py]
    
    %% Validación
    PL -->|Paso 1: Validación Física| VAL{¿Datos en Rango?}
    VAL -->|No| ERR[Rechazar Entrada / ValueError]
    VAL -->|Sí| COMP_C[Componente C: Detector de Anomalías]
    VAL -->|Sí| COMP_A[Componente A: Árbol de Decisión]
    VAL -->|Sí| COMP_B[Componente B: MLP Shadow Mode]

    %% Componente C (Paralelo)
    COMP_C -->|Reconstrucción MSE| ANOM{¿MSE > Umbral?}
    ANOM -->|Sí| ALERTA_ANOM[Activar Alerta de Anomalía y Variables Sospechosas]
    ANOM -->|No| NORMAL[Sin anomalías detectadas]

    %% Componente A
    COMP_A -->|Clasificación y Regresión CART| PRED_A[Dosis Sugerida por Árbol]
    COMP_A -->|Validación de Límites| ALERTA_CHEM[Alertas Químicas de pH/OD]

    %% Componente B
    COMP_B -->|Predicción Red Neuronal| PRED_B[Dosis Sugerida por MLP]

    %% Fusión y Árbitro
    PRED_A --> ARB[Árbitro de Pesos]
    PRED_B --> ARB
    
    ARB -->|MAE Acumulado| CALC_PESOS[peso_arbol * Dosis_A + peso_mlp * Dosis_B]
    CALC_PESOS -->|Clamping de dosis| DOSIS_FINAL[Dosis Combinada Acotada]

    %% Retorno de Respuesta
    DOSIS_FINAL --> RESP[RespuestaPipeline Unificada]
    ALERTA_ANOM --> RESP
    NORMAL --> RESP
    ALERTA_CHEM --> RESP
    
    RESP -->|Visualización en Pantalla| OPERADOR[Operador en Planta]

    %% Retroalimentación (Entrenamiento Online)
    OPERADOR -->|Ingreso de Prueba de Jarras Exitosa| JARRA[pipeline.registrar_jarra]
    JARRA -->|Condición Inicial| RETRAIN_C[Ajustar Umbral Autoencoder]
    JARRA -->|Ground Truth del Operador| RETRAIN_B[partial_fit MLP]
    RETRAIN_C --> DISK[(Modelos y Parámetros en Disco .joblib / .pt / .json)]
    RETRAIN_B --> DISK
```

---

## 2. Diagrama de Proceso (ASCII)

Para sistemas de visualización de texto plano, aquí se muestra el flujo general de ejecución:

```
[ SENSORES / UI ] ──► (pH, Temp, TDS, OD)
       │
       ▼
 [ VALIDACIÓN ] ──► ¿Fuera de rangos físicos? ──► SÍ ──► [ ERROR / BLOQUEO ]
       │ NO
       ├───────────────────────────────┬──────────────────────────────┐
       ▼                               ▼                              ▼
[ COMPONENTE C ]                [ COMPONENTE A ]               [ COMPONENTE B ]
  Autoencoder                    Árbol CART Base                 MLP Shadow
       │                               │                              │
       ▼                               ▼                              ▼
(Reconstrucción MSE)            (Predicción Base)             (Predicción Shadow)
       │                               │                              │
       ▼                               └──────────────┬───────────────┘
 ¿Supera Umbral?                                      │
   SÍ ──► [ ALERTA ANOMALÍA ]                         ▼
   NO ──► [ ESTADO NORMAL ]                    [  ÁRBITRO DE PESOS  ]
       │                                       (Compara MAE histórico)
       │                                              │
       │                                              ▼
       │                                       (Ajuste de pesos y
       │                                        fusión de dosis)
       │                                              │
       ▼                                              ▼
       └───────────────────────┬──────────────────────┘
                               ▼
                    [ RESPUESTA PIPELINE ] ──► (Pantalla UI)
                               │
                               ▼
                [ REGISTRO DE PRUEBAS DE JARRAS ]
                               │
                               ▼
                  [ APRENDIZAJE ONLINE EN EDGE ]
                 (partial_fit MLP & Umbral Autoencoder)
```

---

## 3. Fases del Proceso Completo

1. **Captura y Validación**: Se lee el vector de 4 variables. Si algún sensor entrega lecturas erróneas fuera de los límites de diseño, el flujo se detiene para evitar dosificaciones erróneas.
2. **Evaluación de Seguridad (Componente C)**: El Autoencoder analiza la combinación de las variables de entrada. Si detecta que es atípica, notifica al operador de inmediato (sin detener la dosificación) para que tome precauciones adicionales.
3. **Inferencia Dual**:
   - El **Árbol de Decisión** genera una dosificación base (robusta y explicable).
   - El **MLP** genera una dosificación basada en lo aprendido de los operadores.
4. **Ponderación por el Árbitro**: Se evalúa el error histórico reciente de ambos modelos. Se calcula la recomendación combinada ponderando las dos predicciones según su MAE.
5. **Generación del Reporte**: Se retorna la dosificación final junto con alertas de seguridad (como adición manual urgente de NaOH/H2SO4 si el pH es extremo, o aireación si el oxígeno es muy bajo).
6. **Bucle de Aprendizaje**: Cuando el operador realiza una prueba física de jarras en el laboratorio y la registra como exitosa, el sistema la consume para entrenar incrementalmente al MLP en caliente y actualizar el umbral del Autoencoder.
