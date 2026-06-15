# MCP: Claritech

Claritech es un sistema ciberfísico inteligente diseñado para el monitoreo y tratamiento (potabilización) de agua en la zona sur de Tamaulipas. El sistema opera de forma local bajo el paradigma de **Edge Computing** e **IA local**, garantizando operatividad continua en entornos industriales incluso con conectividad a internet nula o inestable.

## Datos de Entrada (Sensores)
El sistema recibe un vector de 4 variables fisicoquímicas del agua cruda:
1. **pH** (rango: 0.0 - 14.0)
2. **Temperatura** (rango: 0.0 - 50.0 °C)
3. **Sólidos Disueltos Totales (TDS)** (rango: 0.0 - 3000.0 mg/L)
4. **Oxígeno Disuelto (OD)** (rango: 0.0 - 20.0 mg/L)

## Arquitectura de Machine Learning
El sistema implementa un enfoque hibrido local con cuatro modelos independientes:
1. **Componente A (Arbol de Decision CART):** Modelo baseline determinista implementado con `scikit-learn`. Ofrece explicabilidad y dosificacion segura de coagulante/floculante mediante reglas quimicas teoricas estandarizadas. Actua como el fallback seguro (red de seguridad).
2. **Componente B (Multi-Layer Perceptron - MLP):** Red neuronal local que corre en modo sombra (Shadow Mode). Aprende de manera incremental e instantanea (Online Learning) a partir de los datos exitosos ingresados por los operadores (pruebas de jarras). Un arbitro dinamico ajusta el peso (`peso_mlp`) basandose en el MAE de predicciones anteriores frente al arbol.
3. **Componente C (Autoencoder):** Red neuronal feed-forward simetrica implementada en `PyTorch` para la deteccion de anomalias. Si el error de reconstruccion (MSE) supera el umbral calibrado (Percentil 95), dispara alertas automaticas de anomalia fisicoquimica del agua.
4. **Componente D (Clasificador de Potabilidad - MLP):** Red neuronal `MLPClassifier` de Scikit-Learn entrenada sobre el dataset `water_potability.csv` (3,276 registros, 9 parametros fisicoquimicos). Clasifica si el agua es apta para consumo humano (Potable / No Potable). Implementa imputacion por mediana para valores faltantes y sobremuestreo de la clase minoritaria para manejar el desbalance de clases (61% No Potable / 39% Potable).

## Orquestador del Pipeline
El archivo `pipeline.py` actua como punto de entrada unificado para la UI:
- Recibe los parametros fisicos `(ph, temp, tds, od)` tras una validacion estricta.
- Coordina los 4 componentes de manera silenciosa:
  1. Extrae anomalias del Autoencoder (Componente C).
  2. Imputa los parametros faltantes y obtiene la probabilidad de potabilidad (Componente D).
  3. Calcula la dosis base con el Arbol CART (Componente A).
  4. Ajusta la dosis final con el MLP Shadow Mode (Componente B).
- Retorna un objeto unificado `RespuestaPipeline` que incluye la dosis recomendada, trazabilidad de pesos, alertas quimicas, alertas de anomalias (MSE) y el veredicto/probabilidad de **Potabilidad**.
- Registra y procesa pruebas de jarras para alimentar el aprendizaje en caliente de la red neuronal B y calibrar el umbral normal del Componente C.

## Estructura del Codigo ML
- [componente_a_arbol_decision.py](file:///c:/Users/Max/Downloads/CLARITECH/src/componente_a_arbol_decision.py): Logica de inferencia y entrenamiento CART.
- [componente_b_mlp_shadow.py](file:///c:/Users/Max/Downloads/CLARITECH/src/componente_b_mlp_shadow.py): Red neuronal MLP, gestor de pesos (Arbitro) e ingesta de pruebas de jarras.
- [componente_c_autoencoder.py](file:///c:/Users/Max/Downloads/CLARITECH/src/componente_c_autoencoder.py): Autoencoder PyTorch y MinMaxScaler local.
- [pipeline.py](file:///c:/Users/Max/Downloads/CLARITECH/src/pipeline.py): Orquestador unificado, serializacion de modelos (.joblib y .pt) e inferencia.
- [potabilidad_entrenamiento.py](file:///c:/Users/Max/Downloads/CLARITECH/src/potabilidad_entrenamiento.py): Pipeline completo de limpieza de datos, sobremuestreo balanceado y entrenamiento del Componente D.
- [componente_d_potabilidad.py](file:///c:/Users/Max/Downloads/CLARITECH/src/componente_d_potabilidad.py): Clase `ClasificadorPotabilidad` para inferencia local de potabilidad con soporte de parametros faltantes.
