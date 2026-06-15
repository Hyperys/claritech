"""
Claritech - Pipeline de Limpieza y Entrenamiento de Potabilidad de Agua
======================================================================
Este script lee el dataset 'water_potability.csv', realiza la limpieza
imputando nulos mediante la mediana, escala las características y entrena
una Red Neuronal (MLPClassifier) para clasificar la potabilidad del agua.

Guarda el modelo entrenado, el imputador y el escalador en un único
archivo serializado (.joblib) para su uso en producción.
"""

import os
import numpy as np
import pandas as pd
import joblib
from sklearn.model_selection import train_test_split
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import classification_report, accuracy_score, confusion_matrix

# Rutas de archivos
CSV_PATH = os.path.join("DatasetPotable", "water_potability.csv")
MODEL_OUT_PATH = "claritech_componente_d.joblib"

def entrenar_potabilidad():
    print("=" * 70)
    print("  CLARITECH — Entrenamiento de Red Neuronal para Potabilidad")
    print("=" * 70)

    # 1. Cargar el dataset
    if not os.path.exists(CSV_PATH):
        raise FileNotFoundError(f"No se encontró el dataset en: {CSV_PATH}")

    print(f"Cargando dataset desde: {CSV_PATH}...")
    df = pd.read_csv(CSV_PATH)
    print(f"Datos cargados. Formato original: {df.shape}")

    # Separar características (X) y objetivo (y)
    # Columnas: ph, Hardness, Solids, Chloramines, Sulfate, Conductivity,
    #           Organic_carbon, Trihalomethanes, Turbidity, Potability
    features = [
        "ph", "Hardness", "Solids", "Chloramines", "Sulfate",
        "Conductivity", "Organic_carbon", "Trihalomethanes", "Turbidity"
    ]
    X = df[features].values
    y = df["Potability"].values

    # 2. Dividir en conjuntos de entrenamiento y prueba (80% / 20%)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )
    print(f"Set de Entrenamiento: {X_train.shape[0]} muestras")
    print(f"Set de Prueba       : {X_test.shape[0]} muestras")

    # 3. Limpieza de datos (Imputación por mediana basada en el conjunto de entrenamiento)
    print("\n[Limpieza] Configurando imputador por mediana...")
    imputer = SimpleImputer(strategy="median")
    X_train_imputed = imputer.fit_transform(X_train)
    X_test_imputed = imputer.transform(X_test)
    
    # Imprimir las medianas aprendidas para trazabilidad
    for name, med in zip(features, imputer.statistics_):
        print(f"  - Mediana de {name:15}: {med:.4f}")

    # 4. Escalamiento de características (Estandarización)
    print("\n[Escalamiento] Ajustando StandardScaler...")
    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train_imputed)
    X_test_scaled = scaler.transform(X_test_imputed)

    # 5. Balanceo de clases por sobremuestreo (MLPClassifier no soporta sample_weight)
    # El dataset tiene 61% No Potable vs 39% Potable — sin balanceo, el modelo ignora
    # la clase Potable resultando en recall del 39%, inaceptable para un sistema hídrico.
    print("\n[Balanceo] Aplicando sobremuestreo de clase minoritaria (Potable)...")
    rng = np.random.default_rng(42)
    idx_potable = np.where(y_train == 1)[0]
    idx_no_potable = np.where(y_train == 0)[0]
    n_oversample = len(idx_no_potable) - len(idx_potable)   # déficit a rellenar
    idx_potable_extra = rng.choice(idx_potable, size=n_oversample, replace=True)
    X_train_bal = np.vstack([X_train_scaled, X_train_scaled[idx_potable_extra]])
    y_train_bal = np.concatenate([y_train, y_train[idx_potable_extra]])
    # Mezclar aleatoriamente
    shuffle_idx = rng.permutation(len(X_train_bal))
    X_train_bal, y_train_bal = X_train_bal[shuffle_idx], y_train_bal[shuffle_idx]
    print(f"  Muestras originales : {len(X_train_scaled)} | Tras balanceo: {len(X_train_bal)}")
    print(f"  No Potable: {(y_train_bal == 0).sum()} | Potable: {(y_train_bal == 1).sum()}")

    # 6. Configurar y entrenar el MLPClassifier (Red Neuronal)
    print("\n[Entrenamiento] Inicializando red neuronal MLP (arquitectura mejorada 128->64->32)...")
    mlp = MLPClassifier(
        hidden_layer_sizes=(128, 64, 32),
        activation="relu",
        solver="adam",
        learning_rate="adaptive",
        learning_rate_init=0.001,
        max_iter=1000,
        early_stopping=True,
        validation_fraction=0.12,
        n_iter_no_change=30,
        random_state=42,
        verbose=False
    )

    print("Entrenando red neuronal (con early stopping, datos balanceados)...")
    mlp.fit(X_train_bal, y_train_bal)
    print(f"Entrenamiento completado en {mlp.n_iter_} iteraciones.")

    # 7. Evaluación del modelo (sobre el set de prueba original — sin sobremuestreo)
    y_pred = mlp.predict(X_test_scaled)
    y_proba = mlp.predict_proba(X_test_scaled)[:, 1]
    acc = accuracy_score(y_test, y_pred)

    print("\n" + "-" * 50)
    print("  RESULTADOS DE LA EVALUACIÓN (Conjunto de Prueba Original)")
    print("-" * 50)
    print(f"Exactitud (Accuracy): {acc:.4f} ({acc * 100:.2f}%)")
    print("\nReporte de Clasificación:")
    print(classification_report(y_test, y_pred, target_names=["No Potable", "Potable"]))

    print("Matriz de Confusión:")
    cm = confusion_matrix(y_test, y_pred)
    print(f"  [VN={cm[0,0]:<3}  FP={cm[0,1]:<3}] (Real No Potable)")
    print(f"  [FN={cm[1,0]:<3}  VP={cm[1,1]:<3}] (Real Potable)")
    print("-" * 50)

    # 8. Serializar y guardar artefactos para Edge
    print(f"\nGuardando modelo y preprocesadores en: {MODEL_OUT_PATH}...")
    payload = {
        "imputer": imputer,
        "scaler": scaler,
        "model": mlp,
        "features": features,
        "accuracy": acc,
        "arquitectura": "128-64-32 ReLU + Adam + Sobremuestreo balanceado",
        "fecha_entrenamiento": pd.Timestamp.now().isoformat()
    }
    joblib.dump(payload, MODEL_OUT_PATH)
    print("¡Proceso finalizado con éxito!")

if __name__ == "__main__":
    entrenar_potabilidad()
