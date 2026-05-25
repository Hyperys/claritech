# Contexto General del Proyecto: Claritech

Actúa como un Arquitecto de Machine Learning e Ingeniero de Edge Computing. Necesito tu asistencia para desarrollar y estructurar el código y la lógica de un proyecto llamado **Claritech**. 

## 1. Naturaleza del Proyecto
[cite_start]Claritech es un sistema ciberfísico de monitoreo inteligente para el tratamiento y potabilización de agua[cite: 2]. [cite_start]Su diferenciador clave es que opera basado en Edge Computing e IA local, garantizando la continuidad de la operación incluso en entornos industriales con conectividad nula o inestable[cite: 7, 11]. [cite_start]El sistema está pensado para plantas en la zona sur de Tamaulipas[cite: 22].

## 2. Variables de Entrada
[cite_start]El sistema captura datos en tiempo real mediante 4 sensores específicos[cite: 4, 16]:
1. pH
2. Temperatura
3. Sólidos Disueltos Totales (TDS)
4. Oxigenación Disuelta (OD)

## 3. Arquitectura de Machine Learning (Enfoque Híbrido)
[cite_start]El procesamiento de datos, la limpieza, la detección de anomalías y las predicciones se ejecutan localmente en la Capa Edge[cite: 27]. [cite_start]El núcleo de la toma de decisiones (recomendación de dosis de coagulantes como PAC/Sulfato de Aluminio y floculantes [cite: 108]) utilizará un enfoque híbrido compuesto por tres modelos:

### Componente A: El Agente Reactivo Baseline (Árbol de Decisión - ID3/CART)
- **Tecnología:** `scikit-learn` (DecisionTreeClassifier / Regressor).
- **Función:** Es la principal línea de defensa y control. Contiene reglas "duras" y seguras predefinidas basadas en tablas de dosificación químicas estándar.
- **Por qué:** Garantiza explicabilidad total para los operadores. [cite_start]Si la red neuronal falla o no tiene suficientes datos, el árbol de decisión siempre dará una recomendación segura y rastreable[cite: 30, 32].

### Componente B: Aprendizaje Continuo (Red Neuronal en Modo Sombra)
- **Tecnología:** Perceptrón Multicapa (MLP Regressor).
- [cite_start]**Función:** Se inicializa con los mismos datos teóricos del árbol, pero se recalibra constantemente (Online Learning) utilizando los datos reales y exitosos ingresados por los operadores (como pruebas de jarras)[cite: 29, 54].
- **Mecánica (Shadow Mode):** Esta red corre en segundo plano. Analiza las mismas entradas que el árbol y genera su propia predicción de dosificación. El sistema compara el error del Árbol vs. el error de la Red Neuronal frente a la realidad de la planta. Cuando la Red Neuronal demuestra ser consistentemente más precisa que las reglas estáticas del árbol, se le otorga el peso principal para la toma de decisiones.

### Componente C: Detección de Anomalías (Autoencoders)
- **Tecnología:** Red Neuronal Autoencoder (Aprendizaje No Supervisado).
- **Función:** Su único trabajo es monitorear el vector de las 4 variables de entrada e intentar reconstruirlo. 
- **Mecánica:** Si el error de reconstrucción supera un umbral definido, significa que el agua presenta una combinación fisicoquímica atípica que el sistema nunca ha visto. [cite_start]Esto dispara inmediatamente alertas automáticas ante cambios relevantes para los operadores, actuando como un sistema de prevención temprana[cite: 27, 42].

## 4. Restricciones de Desarrollo
- [cite_start]**Solo Local:** Todo el código debe estar optimizado para correr en un entorno local (Edge)[cite: 53]. No propongas soluciones basadas en APIs de la nube (AWS, Azure, GCP).
- **Sin LLMs por ahora:** No incluyas agentes conversacionales, RAG ni procesamiento de lenguaje natural en esta fase. Todo el enfoque debe estar en regresión numérica, clasificación matemática y detección de anomalías.

## Instrucción Actual
Teniendo todo este contexto en cuenta, confirma que has entendido la arquitectura respondiendo únicamente con un resumen técnico de 3 viñetas sobre cómo estructurarías el pipeline de datos para estos 3 modelos en Python. No generes el código completo aún.