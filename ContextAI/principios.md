# Principios de Programación Utilizados en Claritech

El desarrollo del software de aprendizaje automático y control químico de Claritech se rige por una serie de principios de ingeniería de software orientados a la seguridad, mantenibilidad y robustez de los sistemas embebidos u operados en la capa Edge.

---

## 1. Principio de Responsabilidad Única (SRP)
Cada componente del pipeline de Claritech está encapsulado en su propio módulo y archivo fuente:
* **`componente_a_arbol_decision.py`**: Únicamente gestiona las reglas basadas en árboles de decisión (Baseline).
* **`componente_b_mlp_shadow.py`**: Únicamente gestiona la red neuronal MLP y la lógica de arbitraje de pesos de la dosificación.
* **`componente_c_autoencoder.py`**: Únicamente gestiona el Autoencoder en PyTorch para la detección y aislamiento de anomalías fisicoquímicas.
* **`pipeline.py`**: Orquesta el flujo completo de inferencia, validación general de datos y registro de pruebas de jarras.

## 2. Desacoplamiento mediante Contratos de Datos (Dataclasses)
El intercambio de información entre el frontend (interfaz de usuario) y el motor de IA local se realiza mediante estructuras de datos tipadas y bien definidas usando `dataclasses`:
* **`DatosJarra`**: Contrato estricto que modela los datos ingresados por el operador en una prueba física (condición inicial, dosis aplicada, resultado y condición final).
* **`RespuestaPipeline`**: Unifica los resultados de la inferencia (dosis recomendada, tipo de químico, alertas de pH/oxígeno, estatus de anomalías y nivel de confianza) en un objeto fácilmente serializable a JSON.
Esto permite desacoplar por completo la interfaz gráfica del procesamiento matemático.

## 3. Programación Defensiva y Validación Extrema
Dado que las recomendaciones de dosificación regulan la adición de productos químicos reales en una planta potabilizadora, el código implementa mecanismos estrictos de defensa:
* **Validación de Rangos Físicos**: El pipeline valida inmediatamente los 4 sensores físicoquímicos contra rangos máximos y mínimos imposibles de sobrepasar físicamente (ej. pH entre 0 y 14, temperatura entre 0 y 50 °C). Si un sensor falla catastróficamente dando lecturas erróneas, el pipeline rechaza la evaluación arrojando un error controlado.
* **Acotamiento de Salidas (Clamping)**: Las dosis de coagulantes y floculantes predichas por la red neuronal o los árboles se acotan estrictamente (mediante `np.clip` o condicionales) a rangos de operación seguros y viables en planta (ej. coagulantes en `[10, 80]` mg/L y floculantes en `[0.1, 10]` mg/L). Esto previene que una anomalía matemática de los modelos resulte en una dosificación peligrosa para el consumo humano.

## 4. Degradación Graciosa y Arquitectura de Fallback
El sistema está diseñado para nunca quedarse sin dar una respuesta segura a la planta:
* El **Componente A (Árbol CART)** se entrena inicialmente con la tabla de reglas químicas estándar del operador. Es un modelo deterministicamente seguro que sirve como base constante.
* Si la red neuronal del Componente B está fría (iniciando calibración sin muestras suficientes), el peso del MLP es `0.0`, dándole el `100 %` de la decisión al árbol baseline.
* Solo cuando el MLP demuestra un rendimiento superior en una ventana móvil de evaluación, el sistema disminuye gradualmente el peso del árbol baseline y aumenta el peso del modelo neuronal.

## 5. Aprendizaje en Línea e Incremental (Online Learning)
Para hacer factible el aprendizaje en el Edge (con hardware limitado), el Componente B evita reentrenamientos masivos y lentos de redes neuronales desde cero.
* Se utiliza el método `.partial_fit()` de Scikit-learn, el cual realiza actualizaciones incrementales de los pesos utilizando minilotes (mini-epochs) con las nuevas muestras reales de jarras ingresadas por el operador. Esto permite que el sistema evolucione y se adapte en tiempo real sin requerir potencia de cómputo de servidor.
