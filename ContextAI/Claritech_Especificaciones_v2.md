# Claritech — Especificaciones de Producto v2.0
> Sistema ciberfísico inteligente de monitoreo y potabilización de agua  
> Zona Sur de Tamaulipas · Edge Computing · IA Local  
> Documento generado para orientar el desarrollo de nuevas funcionalidades

---

## Índice
1. [Estado Actual del Sistema](#1-estado-actual-del-sistema)
2. [Nuevas Funcionalidades — Visión General](#2-nuevas-funcionalidades--visión-general)
3. [Roadmap de Implementación (fácil → complejo)](#3-roadmap-de-implementación-fácil--complejo)
4. [Especificaciones Detalladas por Módulo](#4-especificaciones-detalladas-por-módulo)
5. [Arquitectura de Roles y Permisos](#5-arquitectura-de-roles-y-permisos)
6. [Restricciones Globales](#6-restricciones-globales)

---

## 1. Estado Actual del Sistema

El núcleo de ML de Claritech está funcional y opera bajo los siguientes módulos:

| Componente | Tecnología | Estado |
|---|---|---|
| Componente A — Árbol CART | scikit-learn | ✅ Funcional |
| Componente B — MLP Shadow Mode | scikit-learn (partial_fit) | ✅ Funcional |
| Componente C — Autoencoder Anomalías | PyTorch | ✅ Funcional |
| Componente D — Clasificador Potabilidad | scikit-learn MLPClassifier | ✅ Funcional |
| Pipeline Orquestador | pipeline.py | ✅ Funcional |
| UI Operativo | Interfaz actual | ✅ Funcional |

**La UI del operativo actual permite:**
- Ingreso manual de parámetros (pH, Temp, TDS, OD, coagulantes, floculantes)
- Lectura hardcodeada desde sensores físicos
- Recomendación de dosis vía árbol de decisión + red neuronal
- Historial de operaciones
- Módulo de diagnóstico (sensores, notificaciones, alertas)

---

## 2. Nuevas Funcionalidades — Visión General

Las siguientes funcionalidades fueron definidas en sesión de levantamiento de requerimientos:

| ID | Módulo | Rol principal |
|---|---|---|
| F-01 | Sistema de autenticación y roles | Superusuario Claritech (interno) |
| F-02 | Gestión de usuarios | Superusuario Claritech (interno) |
| F-03 | Log de auditoría de acciones críticas | Superusuario Claritech (interno) |
| F-04 | Reporte estilo ticket (historial de incidencias) | Operativo / Administrativo | Gerente
| F-05 | Generación de reportes PDF a demanda | Administrativo / Gerente |
| F-06 | Módulo de mantenimiento de sensores | Superusuario / Operativo |
| F-07 | Impacto de turbidez alta (lenguaje ejecutivo) | Administrativo / Gerente |
| F-08 | Huella hídrica (KPIs mensuales comparativos) | Administrativo / Gerente |
| F-09 | Croquis interactivo de puntos de muestreo | Gerente (configura) / Todos (consultan) |
| F-10 | Reportes PDF con tendencias, anomalías y calificación general | Administrativo / Gerente |
| F-11 | Líneas de producción configurables | Superusuario Claritech (interno) |

---

## 3. Roadmap de Implementación (fácil → complejo)

Las fases están ordenadas por **complejidad técnica ascendente**, dependencias lógicas y valor inmediato entregado.

```
FASE 1 — Fundación (sin esto nada más funciona)
  └─ F-01: Autenticación + Roles
  └─ F-02: Gestión de Usuarios

FASE 2 — Trazabilidad Operativa
  └─ F-03: Log de Auditoría de Acciones Críticas
  └─ F-04: Reporte Estilo Ticket (Historial de Incidencias)

FASE 3 — Inteligencia Administrativa
  └─ F-07: Impacto de Turbidez Alta (Lenguaje Ejecutivo)
  └─ F-06: Módulo de Mantenimiento de Sensores
  └─ F-11: Líneas de Producción Configurables

FASE 4 — Reportería y KPIs
  └─ F-08: Huella Hídrica
  └─ F-05 + F-10: Reportes PDF (Ticket simple → PDF completo con tendencias)

FASE 5 — Visualización Espacial (más compleja)
  └─ F-09: Croquis Interactivo de Puntos de Muestreo
```

### Justificación de orden

- **Fase 1 primero** porque todos los demás módulos dependen de saber quién es el usuario y qué rol tiene. Sin autenticación, el log de auditoría no tiene sujeto, el reporte no sabe quién lo generó, y el croquis no sabe quién puede editarlo.
- **Fase 2** aprovecha la identidad del usuario ya establecida para registrar acciones. El ticket es una extensión directa del historial existente en la UI del operativo.
- **Fase 3** son módulos de lógica de negocio relativamente autocontenidos; no requieren integraciones complejas entre sí.
- **Fase 4** depende de que existan datos acumulados (tickets, lecturas, volúmenes) para poder graficarlos y exportarlos con significado.
- **Fase 5** es la más compleja por el editor de planos, la vinculación de puntos a sensores y la representación en tiempo real.

---

## 4. Especificaciones Detalladas por Módulo

---

### F-01 · Autenticación con Usuario y Contraseña + Roles
**Fase:** 1 | **Prioridad:** Crítica | **Complejidad:** Baja

**Descripción:**  
Sistema de login local (Edge, sin servicios de nube) que controla el acceso al dashboard según el rol asignado al usuario. Existen 4 roles en total: 3 visibles para el cliente (Operativo, Administrativo, Gerente) y 1 rol interno de Claritech (Superusuario) que no es visible ni accesible desde la UI del cliente.

**Jerarquía de roles (menor → mayor acceso):**

| Rol | Visible para cliente | Descripción |
|---|:---:|---|
| Operativo | ✅ | Opera la planta, ingresa datos, registra pruebas de jarras |
| Administrativo | ✅ | Perfil de oficina: reportes, KPIs, presenta datos a gerencia |
| Gerente | ✅ | Máximo acceso del cliente, visión total y configuración del plano |
| Superusuario Claritech | ❌ | Interno, gestiona usuarios, configuración técnica del sistema |

**Requerimientos funcionales:**
- Pantalla de login única con campos: usuario, contraseña
- Contraseñas almacenadas con hashing seguro (bcrypt o argon2)
- Sesiones con token JWT local con tiempo de expiración configurable
- Redirección automática al dashboard correspondiente según rol tras el login
- Cierre de sesión manual y por inactividad (timeout configurable por el Superusuario)
- Bloqueo de cuenta tras N intentos fallidos (configurable por el Superusuario)

**Escalabilidad futura documentada (no implementar ahora):**
- 2FA (TOTP / SMS)
- Cifrado de datos en disco y en tránsito (TLS)
- Integración con LDAP / Active Directory

**Criterios de aceptación:**
- Un usuario con rol `operativo` que intente acceder a rutas de otros roles recibe error 403
- El sistema bloquea la cuenta tras 5 intentos fallidos por defecto
- La sesión expira y redirige al login tras el tiempo configurado
- El panel del Superusuario no aparece en el menú de ningún rol de cliente

---

### F-02 · Gestión de Usuarios
**Fase:** 1 | **Prioridad:** Crítica | **Complejidad:** Baja

**Descripción:**  
Panel de administración de cuentas de usuario, accesible únicamente por el Superusuario Claritech. Los roles de cliente no gestionan usuarios entre sí.

**Requerimientos funcionales:**
- El **Superusuario Claritech** puede: crear usuarios, editar datos, asignar rol (Operativo / Administrativo / Gerente), resetear contraseña, activar/desactivar cuenta, eliminar cuenta
- El **Gerente** puede: ver la lista de usuarios de su planta, desactivar cuentas de Operativos y Administrativos bajo su cargo
- El **Administrativo** y el **Operativo** no tienen acceso a gestión de usuarios
- Campos por usuario: nombre completo, correo, usuario (único), rol, planta asignada, fecha de creación, último acceso, estado (activo/inactivo)
- El Superusuario no puede eliminarse a sí mismo ni desactivarse

**Criterios de aceptación:**
- Un Administrativo o Gerente que intente crear un usuario recibe error 403 con mensaje claro
- Al desactivar un usuario con sesión activa, su sesión se invalida inmediatamente
- El sistema no permite dos usuarios con el mismo nombre de usuario

---

### F-03 · Log de Auditoría de Acciones Críticas
**Fase:** 2 | **Prioridad:** Alta | **Complejidad:** Baja-Media

**Descripción:**  
Registro inmutable de acciones sensibles realizadas por cualquier usuario, visible para el Admin en el dashboard.

**Acciones que generan entrada en el log:**
- Login exitoso y fallido (con IP y timestamp)
- Cierre de sesión
- Creación, edición, desactivación o eliminación de usuarios
- Registro de prueba de jarras (dosificación)
- Generación de reporte PDF
- Modificación de umbrales de sensores o mantenimiento
- Disparo de alerta de anomalía confirmada
- Ingreso de volumen para huella hídrica
- Cambios en configuración de líneas de producción

**Estructura de cada entrada del log:**

```
{
  "id_log": "UUID autogenerado",
  "timestamp": "ISO 8601",
  "usuario": "nombre_usuario",
  "rol": "operativo | administrativo | gerente | superusuario",
  "accion": "descripción_corta_estandarizada",
  "detalle": "descripción extendida o payload relevante",
  "ip": "dirección IP del cliente",
  "resultado": "exitoso | fallido | bloqueado"
}
```

**Visualización en dashboard del Superusuario Claritech:**
- Tabla paginada con filtros por: usuario, tipo de acción, rango de fechas, resultado
- Exportable a CSV

**Criterios de aceptación:**
- Cada acción crítica genera su entrada en menos de 500ms
- El log es de solo lectura; ningún rol puede editar ni eliminar entradas
- El Superusuario puede filtrar por usuario específico y ver todas sus acciones

---

### F-04 · Reporte Estilo Ticket (Historial de Incidencias)
**Fase:** 2 | **Prioridad:** Alta | **Complejidad:** Baja-Media

**Descripción:**  
Extensión del historial actual del operativo. Cada registro de dosificación o evento relevante genera un ticket numerado y trazable.

**Campos del ticket (generados automáticamente o por el sistema):**
| Campo | Origen |
|---|---|
| Número de incidencia | Autoincremental, generado por el sistema (ej. CLT-2024-0001) |
| Fecha y hora | Sistema (timestamp automático) |
| Operador responsable | Sesión activa al momento del registro |
| Punto de muestreo | Seleccionado por el operador |
| Línea de producción | Asociada al punto de muestreo |
| Parámetros del agua | pH, Temp, TDS, OD (al momento del registro) |
| Dosis recomendada por sistema | Árbol + MLP (automático) |
| Dosis aplicada real | Ingresada por el operador |
| Acción tomada | Campo de selección (lista + opción "otro") |
| Observaciones | Campo de texto libre |
| Estado del ticket | Abierto / Cerrado / En seguimiento |
| Alertas activas al momento | Snapshot de alertas del sistema |

**Cumplimiento mensual:**
- El sistema calcula automáticamente el % de registros en rango óptimo vs. fuera de norma por mes
- Se muestra como indicador en el dashboard del gerente

**Criterios de aceptación:**
- El número de incidencia nunca se repite aunque se elimine un ticket
- El operador no puede modificar un ticket una vez guardado (solo agregar observaciones posteriores con timestamp)
- El gerente puede buscar tickets por número, fecha, operador y punto de muestreo

---

### F-05 · Generación de Reportes PDF a Demanda
**Fase:** 4 | **Prioridad:** Alta | **Complejidad:** Media

**Descripción:**  
El rol Administrativo y el Gerente pueden generar un reporte PDF descargable directamente desde el navegador con la información del período que seleccionen. Este módulo es el principal entregable del rol Administrativo, pensado para presentar datos de operación a gerencia y directivos.

**Contenido del reporte PDF:**
1. Encabezado: Logo Claritech, nombre de la planta, período del reporte, fecha de generación, generado por (nombre del gerente)
2. Resumen ejecutivo: calificación general del período (score 0-100), tendencia vs. mes anterior
3. Tabla de incidencias: tickets del período seleccionado
4. Gráficas de tendencias históricas: pH, Temp, TDS, OD por línea de producción
5. Detección temprana de anomalías: listado de eventos con fecha, parámetro, MSE y acción tomada
6. Cumplimiento mensual: % de muestras dentro de norma NOM
7. Estado de mantenimiento de sensores al cierre del período
8. Indicadores de huella hídrica del período

**Calificación general (score):**
- 80-100 → Verde — "Operación Óptima"
- 50-79 → Amarillo — "Operación con Observaciones"
- 0-49 → Rojo — "Operación Crítica — Requiere Atención"

El score se calcula ponderando: % muestras en norma (40%), anomalías detectadas/atendidas (30%), cumplimiento de mantenimiento (20%), tendencia de huella hídrica (10%).

**Entrega:** Descarga directa en el navegador (sin correo por ahora).

**Criterios de aceptación:**
- El PDF se genera en menos de 10 segundos para períodos de hasta 3 meses
- El reporte incluye pie de página con número de página y sello de generación
- El gerente selecciona el rango de fechas antes de generar

---

### F-06 · Módulo de Mantenimiento de Sensores
**Fase:** 3 | **Prioridad:** Alta | **Complejidad:** Media

**Descripción:**  
Sistema de seguimiento del estado de vida y mantenimiento de cada sensor en cada punto de muestreo. **Argumento de venta: evitar visitas correctivas costosas mediante mantenimiento predictivo.**

**Datos por sensor:**
| Campo | Detalle |
|---|---|
| ID del sensor | Identificador único |
| Tipo | pH / Temperatura / TDS / OD |
| Punto de muestreo | Asociado |
| Fecha de instalación | Ingresada por el admin al registrar el sensor |
| Vida útil estimada (días) | Configurable por sensor desde el admin |
| Días transcurridos desde instalación | Calculado automáticamente |
| % de vida útil consumida | (días transcurridos / vida útil) × 100 |
| Último mantenimiento registrado | Fecha ingresada manualmente por el técnico/admin |
| Próximo mantenimiento recomendado | Calculado: umbral configurable por sensor |
| Días sin revisión manual | Calculado automáticamente |
| Estado | Óptimo / Próximo a mantenimiento / Requiere atención urgente / Reemplazo recomendado |

**Umbrales de estado (configurables por sensor, solo Superusuario Claritech):**
- Verde: días sin revisión < 70% del umbral configurado
- Amarillo: días sin revisión entre 70%-99% del umbral
- Rojo: días sin revisión ≥ umbral O vida útil > 90% consumida

**Notificaciones:**
- Alerta visual en el dashboard (badge en módulo de mantenimiento) para Admin y Operativo
- Notificación push en el navegador (PWA-ready)

**Criterios de aceptación:**
- El Admin puede registrar un mantenimiento realizado con fecha, técnico responsable y observaciones
- Al registrar mantenimiento, el contador de "días sin revisión" se reinicia a 0
- El dashboard muestra un semáforo visual por sensor en el croquis de la planta

---

### F-07 · Impacto de Turbidez Alta — Lenguaje Ejecutivo
**Fase:** 3 | **Prioridad:** Media-Alta | **Complejidad:** Baja

**Descripción:**  
Cuando el sistema detecta turbidez alta sostenida (derivada de los parámetros TDS y el análisis del Autoencoder), genera una ficha de impacto potencial traducida a lenguaje administrativo para el rol Admin y Gerente.

**Nota técnica:** Claritech no tiene sensor de turbidez directo. La turbidez alta se infiere cuando TDS supera umbrales críticos y el Autoencoder marca anomalía. Esta inferencia debe estar documentada en la ficha.

**Contenido de la ficha de impacto (3 dimensiones):**

**1. Impacto Económico**
> "La condición actual del agua cruda requiere una dosificación de coagulante estimada entre X y Y mg/L, lo que representa un incremento del Z% respecto al consumo base. Proyectado al mes, esto equivale a un sobrecosto aproximado de $[monto] en insumos químicos."

**2. Riesgo Regulatorio**
> "Los parámetros actuales se encuentran fuera de los límites establecidos por la NOM-127-SSA1 en los indicadores [lista]. Esto expone a la planta a observaciones de auditoría y posibles sanciones en caso de inspección. Se recomienda documentar las acciones correctivas tomadas."

**3. Impacto en Salud Pública**
> "Una turbidez elevada reduce la efectividad de los procesos de desinfección. Si el agua no es corregida antes de su distribución, existe riesgo potencial de presencia de microorganismos patógenos en la red. Se recomienda suspender la distribución hasta confirmar corrección."

**Presentación:** Modal o panel lateral en el dashboard del Gerente y Administrativo, activado automáticamente cuando se detecta la condición. Incluye botón "Marcar como revisado" disponible solo para el Gerente, que genera entrada en el log de auditoría.

**Criterios de aceptación:**
- La ficha se activa solo cuando hay anomalía confirmada por el Componente C
- El lenguaje no incluye términos técnicos de ML (sin mencionar "MSE", "autoencoder", etc.)
- El Admin puede marcar la alerta como atendida con observación libre

---

### F-08 · Huella Hídrica — KPIs Mensuales Comparativos
**Fase:** 4 | **Prioridad:** Media | **Complejidad:** Media

**Descripción:**  
Módulo de seguimiento del consumo y eficiencia hídrica de la planta, con comparativas temporales. El operador ingresa el volumen manualmente y el sistema calcula los indicadores.

**Datos ingresados por el operador:**
- Volumen de agua captada (m³)
- Volumen de agua potable producida y entregada (m³)
- Período al que corresponde (turno / día)

**Indicadores calculados automáticamente:**

| Indicador | Fórmula | Frecuencia |
|---|---|---|
| Eficiencia de producción | (Agua entregada / Agua captada) × 100 | Por registro |
| Pérdidas operativas | Agua captada − Agua entregada | Por registro |
| Consumo de químicos por m³ | (mg de coagulante + floculante usados) / m³ producido | Por registro |
| Huella hídrica neta mensual | Acumulado mensual de pérdidas + químicos / m³ | Mensual |

**Comparativas automáticas:**
- vs. mes anterior (Δ absoluto y Δ %)
- vs. mismo mes del año anterior (Δ absoluto y Δ %)
- Indicador visual: flecha verde (mejora) / flecha roja (deterioro) / guion gris (sin datos anteriores)

**Visualización:**
- KPIs siempre visibles en el dashboard del Gerente y Administrativo (cards superiores)
- Gráfica de barras mensual con las 3 métricas principales
- Tabla de registros individuales por turno/día

**Criterios de aceptación:**
- Si no hay datos del mes anterior o del año anterior, el sistema muestra "Sin datos para comparar" sin romper la UI
- El operador no puede editar un registro de volumen ya guardado (solo el Superusuario Claritech puede)
- Los KPIs se actualizan en tiempo real al guardar un nuevo registro

---

### F-09 · Croquis Interactivo de Puntos de Muestreo
**Fase:** 5 | **Prioridad:** Media | **Complejidad:** Alta

**Descripción:**  
El gerente puede construir un plano esquemático de la planta y ubicar visualmente los puntos de muestreo. Este croquis sirve como interfaz de acceso rápido al estado de cada punto en tiempo real.

**Flujo de configuración (solo Gerente):**
1. El gerente accede al modo "Editar plano" desde el módulo de configuración
2. Dibuja el croquis usando herramientas básicas: áreas rectangulares, líneas de tuberías, etiquetas de texto
3. Coloca "pins" numerados que representan puntos de muestreo
4. Asigna a cada pin: nombre del punto, línea de producción asociada, sensores vinculados
5. Guarda el plano → queda publicado para todos los roles en modo solo lectura

**Visualización en modo consulta (todos los roles):**
- Cada pin muestra un color de estado en tiempo real:
  - 🟢 Verde: todos los parámetros en rango óptimo
  - 🟡 Amarillo: algún parámetro con advertencia
  - 🔴 Rojo: anomalía activa o parámetro fuera de norma
- Al hacer clic en un pin, se despliega un panel con:
  - Valores actuales de los 4 sensores
  - Última dosificación registrada
  - Estado de mantenimiento de sensores del punto
  - Último ticket generado en ese punto

**Restricciones técnicas:**
- El plano se guarda como estructura JSON en el almacenamiento local (Edge)
- No requiere librerías de mapas (Leaflet, Google Maps); se implementa con SVG o Canvas HTML5
- El editor de planos es simplificado (no es AutoCAD); su propósito es comunicación operativa, no ingeniería

**Criterios de aceptación:**
- El gerente puede crear, editar y eliminar el plano sin asistencia técnica
- Agregar un punto de muestreo en el plano no crea automáticamente sensores; deben vincularse manualmente
- Si un sensor de un punto no tiene lectura reciente (> umbral configurable), el pin muestra estado "Sin señal" en gris

---

### F-10 · Tendencias Históricas en Reportes PDF
*(Incluido dentro de F-05 — se especifica por separado para claridad de desarrollo)*

**Gráficas incluidas en el PDF:**
- Línea temporal de pH por punto de muestreo (últimos N días del período)
- Línea temporal de TDS
- Línea temporal de Temperatura
- Línea temporal de OD
- Distribución de anomalías detectadas por mes (barras)
- Evolución del score general mensual

**Formato:** Gráficas generadas server-side como imágenes PNG embebidas en el PDF (usando matplotlib o similar, sin dependencias de frontend).

---

### F-11 · Líneas de Producción Configurables
**Fase:** 3 | **Prioridad:** Media | **Complejidad:** Baja-Media

**Descripción:**  
El Superusuario Claritech define las líneas de producción de la planta durante la instalación y configuración inicial. El Gerente puede consultarlas pero no modificarlas. Cada punto de muestreo se asocia a una línea.

**Campos por línea de producción:**
- ID (autogenerado)
- Nombre de la línea (ej. "Línea A — Captación Norte")
- Descripción corta
- Estado: Activa / Inactiva / En mantenimiento
- Puntos de muestreo asociados (referencia)
- Capacidad nominal (m³/hora) — informativo

**Criterios de aceptación:**
- No se puede eliminar una línea que tiene puntos de muestreo activos asociados
- El cambio de estado de una línea a "En mantenimiento" genera entrada en el log de auditoría

---

## 5. Arquitectura de Roles y Permisos

### Definición de roles

| Rol | Visible para cliente | Perfil |
|---|:---:|---|
| **Operativo** | ✅ | Opera la planta físicamente. Ingresa lecturas, registra pruebas de jarras y volúmenes hídricos. Accede a alertas y diagnóstico en tiempo real. |
| **Administrativo** | ✅ | Perfil de oficina. No opera la planta. Consume reportes, KPIs y tendencias para presentar información a gerencia y directivos. |
| **Gerente** | ✅ | Máximo acceso del cliente. Visión completa de la operación, configura el croquis de planta, puede desactivar usuarios bajo su cargo. |
| **Superusuario Claritech** | ❌ | Rol interno exclusivo de Claritech. Instala, configura y mantiene el sistema. No es parte de la operación diaria del cliente. |

---

### Matriz de permisos

| Funcionalidad | Operativo | Administrativo | Gerente | Superusuario |
|---|:---:|:---:|:---:|:---:|
| Ver dashboard propio | ✅ | ✅ | ✅ | ✅ |
| Ingresar lecturas y pruebas de jarras | ✅ | ❌ | ❌ | ❌ |
| Ver historial de tickets | ✅ (propios) | ✅ (todos) | ✅ (todos) | ✅ (todos) |
| Agregar observaciones a tickets | ✅ | ❌ | ✅ | ✅ |
| Ver alertas y diagnóstico de sensores | ✅ | ❌ | ✅ | ✅ |
| Registrar mantenimiento de sensores | ❌ | ❌ | ❌ | ✅ |
| Ingresar volumen para huella hídrica | ✅ | ❌ | ❌ | ❌ |
| Ver KPIs de huella hídrica | ❌ | ✅ | ✅ | ✅ |
| Ver ficha de impacto de turbidez | ❌ | ✅ | ✅ | ✅ |
| Marcar alerta de turbidez como revisada | ❌ | ❌ | ✅ | ✅ |
| Generar reporte PDF | ❌ | ✅ | ✅ | ✅ |
| Ver croquis interactivo | ✅ | ✅ | ✅ | ✅ |
| Editar croquis (plano + puntos) | ❌ | ❌ | ✅ | ✅ |
| Crear/editar/eliminar usuarios | ❌ | ❌ | ❌ | ✅ |
| Desactivar usuarios | ❌ | ❌ | ✅ (Operativos y Administrativos) | ✅ |
| Ver log de auditoría | ❌ | ❌ | ❌ | ✅ |
| Configurar líneas de producción | ❌ | ❌ | ❌ | ✅ |
| Configurar umbrales de sensores | ❌ | ❌ | ❌ | ✅ |
| Ver normativas NOM en dashboard | ❌ | ✅ | ✅ | ✅ |
| Configurar vida útil y mantenimiento de sensores | ❌ | ❌ | ❌ | ✅ |

---

### Dashboards por rol

**Dashboard Operativo**
- Panel de ingreso de lecturas manuales (ya existe)
- Estado en tiempo real de la planta (alertas activas, anomalías)
- Historial de tickets propios
- Módulo de diagnóstico (sensores, notificaciones)
- Croquis de planta (consulta, solo lectura)
- Formulario de ingreso de volumen hídrico

**Dashboard Administrativo**
- KPIs de huella hídrica (cards superiores con comparativas mensuales)
- Score general de la planta con semáforo (0-100)
- Historial completo de tickets + búsqueda avanzada
- Normativas NOM relevantes
- Ficha de impacto de turbidez (cuando está activa, solo lectura)
- Generación de reportes PDF a demanda
- Croquis de planta (consulta, solo lectura)

**Dashboard Gerente**
- Todo lo del Administrativo
- Croquis interactivo editable (puede construir y modificar el plano)
- Vista de estado de mantenimiento de sensores (solo lectura)
- Botón para desactivar usuarios Operativos y Administrativos
- Marcar alertas de turbidez como revisadas

**Panel Superusuario Claritech** *(acceso interno, no visible al cliente)*
- Log de auditoría completo con filtros y exportación CSV
- Gestión completa de usuarios (crear, editar, asignar rol, eliminar)
- Configuración técnica del sistema (umbrales de sensores, vida útil, líneas de producción)
- Registrar mantenimientos de sensores realizados
- Editar registros de volumen hídrico (corrección de errores)

---

## 6. Restricciones Globales

| Restricción | Detalle |
|---|---|
| **Edge-only** | Todo el sistema corre 100% local. Sin APIs de nube (AWS, GCP, Azure). |
| **Sin LLMs** | No se implementan agentes conversacionales, RAG ni NLP en esta fase. |
| **Más de 30 usuarios simultáneos** | La arquitectura del backend debe soportar concurrencia desde el diseño. Considerar async (FastAPI) y base de datos ligera pero robusta (SQLite con WAL o PostgreSQL local). |
| **Fondo blanco** | El diseño de la UI usa fondo blanco como color base principal en todas las vistas. |
| **Ciberseguridad — Prototipo** | Se implementa: hashing de contraseñas (bcrypt/argon2), JWT local, roles RBAC (4 niveles: Operativo, Administrativo, Gerente, Superusuario), log de acciones críticas. La arquitectura debe documentar el path de escalabilidad a 2FA y cifrado completo. |
| **Sin correo por ahora** | Los reportes PDF se entregan por descarga directa. Las notificaciones son visuales (dashboard) y push (PWA). |
| **Persistencia local** | Los modelos ML ya persisten en `.joblib`, `.pt` y `.json`. La nueva capa de datos (usuarios, tickets, logs, volúmenes) debe usar una base de datos local con backups automáticos configurables. |
| **Lenguaje ejecutivo** | Las alertas de turbidez y la ficha de impacto nunca deben exponer terminología de ML a los roles Administrativo o Gerente. El sistema traduce automáticamente a lenguaje de negocio. |
| **Superusuario oculto** | El rol Superusuario Claritech no aparece en ninguna vista del cliente. Su panel de acceso debe estar en una ruta separada, no enlazada desde la UI pública. |

---

*Documento generado como base para el desarrollo de Claritech v2.0*  
*Última actualización: Junio 2026*
