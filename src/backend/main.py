import sys
import os
import time
import sqlite3
import csv
import io
import json
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import FastAPI, Depends, HTTPException, status, Header, Request, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

# Add the backend directory, 'src' directory, and root directory to python path
sys.path.append(os.path.abspath(os.path.dirname(__file__)))
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from database import (
    get_db_connection,
    init_db,
    record_audit_log,
    create_ticket_for_session,
    params_in_nom_range
)
from auth import (
    hash_password,
    verify_password,
    create_jwt,
    verify_jwt,
    get_current_user,
    check_role
)
from models import (
    LoginRequest,
    UserCreate,
    UserUpdate,
    UserResponse,
    SettingsUpdate,
    PredictInput,
    JarraInput,
    TicketCreate,
    TicketObservationCreate,
    TicketStatusUpdate,
    AuditLogResponse,
    ProductionLineCreate,
    ProductionLineUpdate,
    SensorCreate,
    SensorUpdate,
    MaintenanceCreate,
    TurbidityImpactEvaluate,
    TurbidityImpactReview
)

# Import ML Orchestrator
try:
    from pipeline import ClariTechPipeline
    from componente_b_mlp_shadow import DatosJarra
    pipeline_available = True
except ImportError as e:
    print(f"Advertencia: No se pudo importar el pipeline de ML: {e}")
    pipeline_available = False

app = FastAPI(title="Claritech API", version="2.0")

# Enable CORS for development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize ML Pipeline Singleton
pipeline = None

@app.on_event("startup")
def startup_event():
    global pipeline
    init_db()
    if pipeline_available:
        try:
            pipeline = ClariTechPipeline(verbose=True)
            pipeline.inicializar()
            print("Pipeline de ML de Claritech inicializado con éxito.")
        except Exception as e:
            print(f"Error al inicializar el pipeline de ML: {e}")

def dict_from_row(row):
    return dict(row) if row else None

def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""

def audit_user(current_user: dict) -> tuple[str, str]:
    return current_user.get("sub", "desconocido"), current_user.get("role", "desconocido")

def audit_detail(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False, default=str)

def parse_date(value: str) -> datetime:
    try:
        return datetime.fromisoformat(value[:10])
    except Exception:
        raise HTTPException(status_code=400, detail="Fecha invalida. Use formato YYYY-MM-DD")

def sensor_health(sensor: dict) -> dict:
    today = datetime.now()
    installed = parse_date(sensor["installation_date"])
    elapsed = max((today - installed).days, 0)
    useful_life = max(int(sensor["useful_life_days"] or 1), 1)
    threshold = max(int(sensor["maintenance_threshold_days"] or 1), 1)
    last_maintenance = sensor.get("last_maintenance")
    last_date = parse_date(last_maintenance) if last_maintenance else installed
    days_without_review = max((today - last_date).days, 0)
    life_consumed = min((elapsed / useful_life) * 100, 999)

    if life_consumed >= 100:
        state = "Reemplazo recomendado"
        color = "red"
    elif days_without_review >= threshold or life_consumed > 90:
        state = "Requiere atencion urgente"
        color = "red"
    elif days_without_review >= threshold * 0.7:
        state = "Proximo a mantenimiento"
        color = "yellow"
    else:
        state = "Optimo"
        color = "green"

    next_review = last_date + timedelta(days=threshold)
    sensor.update({
        "elapsed_days": elapsed,
        "life_consumed_percent": round(life_consumed, 1),
        "days_without_review": days_without_review,
        "next_maintenance_recommended": next_review.date().isoformat(),
        "maintenance_state": state,
        "maintenance_color": color
    })
    return sensor

def norm_indicators(ph: float, tds: float, od: float, temp: float) -> list[str]:
    indicators = []
    if ph < 6.5 or ph > 8.5:
        indicators.append("pH")
    if tds > 1000:
        indicators.append("TDS")
    if od < 4.0:
        indicators.append("Oxigeno disuelto")
    if temp < 5.0 or temp > 35.0:
        indicators.append("Temperatura")
    return indicators or ["TDS"]

def build_turbidity_impact(payload: TurbidityImpactEvaluate) -> dict:
    base = max(float(payload.base_coagulant_mgl or 35.0), 1.0)
    estimated = payload.estimated_coagulant_mgl or max(base * 1.25, min(base * 2.2, 20 + payload.tds * 0.035))
    dose_min = round(estimated * 0.9, 2)
    dose_max = round(estimated * 1.1, 2)
    increase = round(((estimated - base) / base) * 100, 1)
    volume_liters = float(payload.monthly_volume_m3 or 25000.0) * 1000
    extra_kg = max((estimated - base), 0) * volume_liters / 1_000_000
    extra_cost = round(extra_kg * float(payload.chemical_cost_per_kg or 48.0), 2)
    return {
        "estimated_coagulant_min": dose_min,
        "estimated_coagulant_max": dose_max,
        "increase_percent": increase,
        "monthly_extra_cost": extra_cost,
        "affected_indicators": norm_indicators(payload.ph, payload.tds, payload.od, payload.temp),
    }

# ═══════════════════════════════════════════════════════════════════════
# CONFIGURACIÓN / SETTINGS HELPERS
# ═══════════════════════════════════════════════════════════════════════

def get_setting(key: str, default: str) -> str:
    conn = get_db_connection()
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    conn.close()
    return row["value"] if row else default

def set_setting(key: str, value: str):
    conn = get_db_connection()
    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, str(value)))
    conn.commit()
    conn.close()

# ═══════════════════════════════════════════════════════════════════════
# AUTH ENDPOINTS (F-01)
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/auth/login")
def login(payload: LoginRequest, request: Request):
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # 1. Fetch setting values
    max_attempts = int(get_setting("max_login_attempts", "5"))
    session_timeout = int(get_setting("session_timeout_minutes", "60"))

    # 2. Fetch User
    row = cursor.execute("""
        SELECT id, name, email, username, password_hash, role, plant, failed_attempts, locked_until, status 
        FROM users WHERE username = ?
    """, (payload.username,)).fetchone()

    if not row:
        record_audit_log(
            usuario=payload.username,
            rol="desconocido",
            accion="login_fallido",
            detalle="Usuario inexistente",
            ip=get_client_ip(request),
            resultado="fallido",
            conn=conn
        )
        conn.commit()
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Usuario o contraseña incorrectos"
        )
    
    user = dict(row)
    now_str = datetime.now().isoformat()

    # 3. Check Account Lockout status
    if user["locked_until"]:
        locked_time = datetime.fromisoformat(user["locked_until"])
        if datetime.now() < locked_time:
            record_audit_log(
                usuario=user["username"],
                rol=user["role"],
                accion="login_bloqueado",
                detalle=f"Cuenta bloqueada hasta {user['locked_until']}",
                ip=get_client_ip(request),
                resultado="bloqueado",
                conn=conn
            )
            conn.commit()
            conn.close()
            time_left = int((locked_time - datetime.now()).total_seconds() / 60) + 1
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cuenta bloqueada temporalmente por seguridad. Intenta de nuevo en {time_left} minutos."
            )
        else:
            # Lock has expired, reset attempts in DB
            cursor.execute("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?", (user["id"],))
            user["failed_attempts"] = 0
            user["locked_until"] = None

    # 4. Check Status Active
    if user["status"] != "active":
        record_audit_log(
            usuario=user["username"],
            rol=user["role"],
            accion="login_bloqueado",
            detalle="Cuenta inactiva",
            ip=get_client_ip(request),
            resultado="bloqueado",
            conn=conn
        )
        conn.commit()
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tu cuenta está desactivada. Contacta al Superusuario Claritech."
        )

    # 5. Verify Password
    if verify_password(payload.password, user["password_hash"]):
        # Success: update access logs and reset failed attempts
        cursor.execute("""
            UPDATE users 
            SET failed_attempts = 0, locked_until = NULL, last_access = ? 
            WHERE id = ?
        """, (now_str, user["id"]))
        record_audit_log(
            usuario=user["username"],
            rol=user["role"],
            accion="login_exitoso",
            detalle="Inicio de sesion correcto",
            ip=get_client_ip(request),
            resultado="exitoso",
            conn=conn
        )
        conn.commit()
        conn.close()

        # Generate JWT Token (1 hour = 3600 seconds as approved by user)
        token_payload = {
            "sub": user["username"],
            "role": user["role"],
            "plant": user["plant"],
            "name": user["name"]
        }
        token = create_jwt(token_payload, expires_in_seconds=session_timeout * 60)

        # Remove password hash before returning
        user.pop("password_hash")
        return {"token": token, "user": user}
    else:
        # Failure: increment failed attempts
        new_attempts = user["failed_attempts"] + 1
        locked_until = None
        detail_msg = "Usuario o contraseña incorrectos"

        if new_attempts >= max_attempts:
            # Lockout account for 15 minutes as approved by user
            lockout_time = datetime.now() + timedelta(minutes=15)
            locked_until = lockout_time.isoformat()
            cursor.execute("""
                UPDATE users 
                SET failed_attempts = ?, locked_until = ? 
                WHERE id = ?
            """, (new_attempts, locked_until, user["id"]))
            detail_msg = f"Cuenta bloqueada temporalmente por 15 minutos tras {max_attempts} intentos fallidos."
        else:
            cursor.execute("UPDATE users SET failed_attempts = ? WHERE id = ?", (new_attempts, user["id"]))
        
        record_audit_log(
            usuario=user["username"],
            rol=user["role"],
            accion="login_fallido",
            detalle=audit_detail({"intentos_fallidos": new_attempts, "bloqueado_hasta": locked_until}),
            ip=get_client_ip(request),
            resultado="bloqueado" if locked_until else "fallido",
            conn=conn
        )
        conn.commit()
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail_msg
        )

@app.get("/api/auth/me")
def get_me(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    row = conn.execute("SELECT id, name, email, username, role, plant, failed_attempts, locked_until, status, created_at, last_access FROM users WHERE username = ?", (current_user["sub"],)).fetchone()
    conn.close()
    
    if not row:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return dict(row)

@app.post("/api/auth/logout")
def logout(request: Request, current_user: dict = Depends(get_current_user)):
    username, role = audit_user(current_user)
    record_audit_log(
        usuario=username,
        rol=role,
        accion="logout",
        detalle="Cierre de sesion manual",
        ip=get_client_ip(request),
        resultado="exitoso"
    )
    return {"message": "Sesion cerrada correctamente"}

# ═══════════════════════════════════════════════════════════════════════
# USER MANAGEMENT ENDPOINTS (F-02)
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/users", response_model=List[UserResponse])
def get_users(current_user: dict = Depends(get_current_user)):
    role = current_user["role"]
    plant = current_user["plant"]
    conn = get_db_connection()

    if role == "superusuario":
        # Superuser can see all users
        rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
    elif role == "gerente":
        # Gerente can only see users of their plant, excluding Superusers
        rows = conn.execute("""
            SELECT * FROM users 
            WHERE plant = ? AND role != 'superusuario' 
            ORDER BY created_at DESC
        """, (plant,)).fetchall()
    else:
        conn.close()
        raise HTTPException(status_code=403, detail="No tienes permisos para ver usuarios")

    users = [dict_from_row(r) for r in rows]
    conn.close()
    return users

@app.post("/api/users", response_model=UserResponse)
def create_user(payload: UserCreate, request: Request, current_user: dict = Depends(check_role(["superusuario"]))):
    conn = get_db_connection()
    cursor = conn.cursor()
    actor, actor_role = audit_user(current_user)

    # Check if username exists
    existing = cursor.execute("SELECT id FROM users WHERE username = ?", (payload.username,)).fetchone()
    if existing:
        record_audit_log(
            usuario=actor,
            rol=actor_role,
            accion="usuario_creacion",
            detalle=audit_detail({"target": payload.username, "motivo": "username_duplicado"}),
            ip=get_client_ip(request),
            resultado="fallido",
            conn=conn
        )
        conn.commit()
        conn.close()
        raise HTTPException(status_code=400, detail="El nombre de usuario ya está en uso")

    # Hash Password
    pw_hash = hash_password(payload.password)

    try:
        cursor.execute("""
            INSERT INTO users (name, email, username, password_hash, role, plant)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (payload.name, payload.email, payload.username, pw_hash, payload.role, payload.plant))
        record_audit_log(
            usuario=actor,
            rol=actor_role,
            accion="usuario_creacion",
            detalle=audit_detail({"target": payload.username, "role": payload.role, "plant": payload.plant}),
            ip=get_client_ip(request),
            resultado="exitoso",
            conn=conn
        )
        conn.commit()
        
        new_id = cursor.lastrowid
        row = cursor.execute("SELECT * FROM users WHERE id = ?", (new_id,)).fetchone()
        conn.close()
        return dict(row)
    except Exception as e:
        record_audit_log(
            usuario=actor,
            rol=actor_role,
            accion="usuario_creacion",
            detalle=audit_detail({"target": payload.username, "error": str(e)}),
            ip=get_client_ip(request),
            resultado="fallido",
            conn=conn
        )
        conn.commit()
        conn.close()
        raise HTTPException(status_code=500, detail=f"Error al registrar usuario: {str(e)}")

@app.put("/api/users/{username}", response_model=UserResponse)
def update_user(username: str, payload: UserUpdate, request: Request, current_user: dict = Depends(get_current_user)):
    role = current_user["role"]
    plant = current_user["plant"]
    conn = get_db_connection()
    cursor = conn.cursor()
    actor, actor_role = audit_user(current_user)

    # Fetch user to update
    row = cursor.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if not row:
        record_audit_log(
            usuario=actor,
            rol=actor_role,
            accion="usuario_edicion",
            detalle=audit_detail({"target": username, "motivo": "usuario_no_encontrado"}),
            ip=get_client_ip(request),
            resultado="fallido",
            conn=conn
        )
        conn.commit()
        conn.close()
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    target_user = dict(row)

    # Validate Permissions
    if role == "superusuario":
        # Superuser has full edits
        pass
    elif role == "gerente":
        # Gerente can only modify Operativos and Administrativos in their same plant
        if target_user["plant"] != plant:
            conn.close()
            raise HTTPException(status_code=403, detail="Solo puedes modificar usuarios de tu misma planta")
        if target_user["role"] not in ["operativo", "administrativo"]:
            conn.close()
            raise HTTPException(status_code=403, detail="Solo puedes modificar Operativos y Administrativos")
        
        # Gerente can only modify status (active/inactive) O unlock account, not details
        if payload.name or payload.email or payload.role or payload.plant or payload.password:
            conn.close()
            raise HTTPException(status_code=403, detail="Un gerente solo puede activar/desactivar o desbloquear cuentas")
    else:
        conn.close()
        raise HTTPException(status_code=403, detail="No tienes permisos para modificar usuarios")

    # Superusers cannot deactivate or lock themselves
    if target_user["username"] == current_user["sub"] and target_user["role"] == "superusuario":
        if payload.status == "inactive":
            conn.close()
            raise HTTPException(status_code=400, detail="Un Superusuario no puede desactivarse a sí mismo")

    # Update Logic
    updates = []
    params = []

    if payload.name is not None and role == "superusuario":
        updates.append("name = ?")
        params.append(payload.name)
    
    if payload.email is not None and role == "superusuario":
        updates.append("email = ?")
        params.append(payload.email)

    if payload.role is not None and role == "superusuario":
        # Prevent demoting self
        if target_user["username"] == current_user["sub"] and payload.role != "superusuario":
            conn.close()
            raise HTTPException(status_code=400, detail="No puedes degradar tu propio rol de Superusuario")
        updates.append("role = ?")
        params.append(payload.role)

    if payload.plant is not None and role == "superusuario":
        updates.append("plant = ?")
        params.append(payload.plant)

    if payload.status is not None:
        updates.append("status = ?")
        params.append(payload.status)
        # If active, reset locking & failed attempts
        if payload.status == "active":
            updates.append("failed_attempts = 0")
            updates.append("locked_until = NULL")

    if payload.password is not None and role == "superusuario":
        updates.append("password_hash = ?")
        params.append(hash_password(payload.password))

    if updates:
        query = f"UPDATE users SET {', '.join(updates)} WHERE username = ?"
        params.append(username)
        cursor.execute(query, tuple(params))
        action_name = "usuario_edicion"
        if payload.password is not None:
            action_name = "usuario_password_reset"
        if payload.status is not None and payload.status != target_user["status"]:
            action_name = "usuario_desactivacion" if payload.status == "inactive" else "usuario_activacion"
        changed_fields = [
            field for field in ["name", "email", "role", "plant", "status", "password"]
            if getattr(payload, field) is not None
        ]
        record_audit_log(
            usuario=actor,
            rol=actor_role,
            accion=action_name,
            detalle=audit_detail({"target": username, "campos": changed_fields}),
            ip=get_client_ip(request),
            resultado="exitoso",
            conn=conn
        )
        conn.commit()

    updated_row = cursor.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    conn.close()
    return dict(updated_row)

@app.delete("/api/users/{username}")
def delete_user(username: str, request: Request, current_user: dict = Depends(check_role(["superusuario"]))):
    actor, actor_role = audit_user(current_user)
    if username == current_user["sub"]:
        record_audit_log(
            usuario=actor,
            rol=actor_role,
            accion="usuario_eliminacion",
            detalle=audit_detail({"target": username, "motivo": "auto_eliminacion_bloqueada"}),
            ip=get_client_ip(request),
            resultado="bloqueado"
        )
        raise HTTPException(status_code=400, detail="No puedes eliminarte a ti mismo")
    
    conn = get_db_connection()
    cursor = conn.cursor()
    
    row = cursor.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
    if not row:
        record_audit_log(
            usuario=actor,
            rol=actor_role,
            accion="usuario_eliminacion",
            detalle=audit_detail({"target": username, "motivo": "usuario_no_encontrado"}),
            ip=get_client_ip(request),
            resultado="fallido",
            conn=conn
        )
        conn.commit()
        conn.close()
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
        
    cursor.execute("DELETE FROM users WHERE username = ?", (username,))
    record_audit_log(
        usuario=actor,
        rol=actor_role,
        accion="usuario_eliminacion",
        detalle=audit_detail({"target": username}),
        ip=get_client_ip(request),
        resultado="exitoso",
        conn=conn
    )
    conn.commit()
    conn.close()
    return {"message": f"Usuario {username} eliminado con éxito"}

# ═══════════════════════════════════════════════════════════════════════
# SYSTEM SETTINGS ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/settings")
def get_settings(current_user: dict = Depends(check_role(["superusuario"]))):
    return {
        "session_timeout_minutes": int(get_setting("session_timeout_minutes", "60")),
        "max_login_attempts": int(get_setting("max_login_attempts", "5"))
    }

@app.put("/api/settings")
def update_settings(payload: SettingsUpdate, request: Request = None, current_user: dict = Depends(check_role(["superusuario"]))):
    changes = {}
    if payload.session_timeout_minutes is not None:
        set_setting("session_timeout_minutes", payload.session_timeout_minutes)
        changes["session_timeout_minutes"] = payload.session_timeout_minutes
    if payload.max_login_attempts is not None:
        set_setting("max_login_attempts", payload.max_login_attempts)
        changes["max_login_attempts"] = payload.max_login_attempts
    if changes:
        record_audit_log(
            usuario=current_user["sub"], rol=current_user["role"],
            accion="configuracion_umbrales",
            detalle=audit_detail(changes),
            ip=get_client_ip(request), resultado="exitoso"
        )
    return {"message": "Configuracion del sistema actualizada con exito"}

# ═══════════════════════════════════════════════════════════════════════
# PROXY DATA ENDPOINTS (Operators, Chemicals, Sessions, Dosing)
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/operators")
def get_operators(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    rows = conn.execute("SELECT * FROM operators ORDER BY name").fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.post("/api/operators")
def create_operator(name: str, code: str, shift: Optional[str] = None, current_user: dict = Depends(check_role(["superusuario"]))):
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("INSERT INTO operators (name, code, shift) VALUES (?, ?, ?)", (name, code, shift))
        conn.commit()
        new_id = cursor.lastrowid
        row = cursor.execute("SELECT * FROM operators WHERE id = ?", (new_id,)).fetchone()
        conn.close()
        return dict(row)
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Código de operador ya en uso")

@app.get("/api/chemicals")
def get_chemicals(type: Optional[str] = None, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    if type:
        rows = conn.execute("SELECT * FROM chemicals WHERE type = ? ORDER BY name", (type,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM chemicals ORDER BY type, name").fetchall()
    conn.close()
    return [dict(r) for r in rows]

# Phase 3: production lines, sensor maintenance, executive turbidity impact

@app.get("/api/production-lines")
def get_production_lines(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    rows = conn.execute("""
        SELECT pl.*,
          (SELECT COUNT(*) FROM sensors s WHERE s.production_line_id = pl.id AND s.status = 'activo') AS active_sampling_points
        FROM production_lines pl
        ORDER BY pl.name
    """).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.post("/api/production-lines")
def create_production_line(payload: ProductionLineCreate, request: Request, current_user: dict = Depends(check_role(["gerente", "superusuario"]))):
    if payload.status not in ("activa", "inactiva", "mantenimiento"):
        raise HTTPException(status_code=400, detail="Estado invalido")
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("""
            INSERT INTO production_lines (name, description, status, capacity_m3h)
            VALUES (?, ?, ?, ?)
        """, (payload.name, payload.description, payload.status, payload.capacity_m3h))
        record_audit_log(
            usuario=current_user["sub"], rol=current_user["role"],
            accion="linea_produccion_creacion",
            detalle=audit_detail({"linea": payload.name, "estado": payload.status}),
            ip=get_client_ip(request), resultado="exitoso", conn=conn
        )
        conn.commit()
        row = cursor.execute("SELECT * FROM production_lines WHERE id = ?", (cursor.lastrowid,)).fetchone()
        conn.close()
        return dict(row)
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Ya existe una linea con ese nombre")

@app.put("/api/production-lines/{line_id}")
def update_production_line(line_id: int, payload: ProductionLineUpdate, request: Request, current_user: dict = Depends(check_role(["gerente", "superusuario"]))):
    conn = get_db_connection()
    cursor = conn.cursor()
    row = cursor.execute("SELECT * FROM production_lines WHERE id = ?", (line_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Linea no encontrada")
    if payload.status and payload.status not in ("activa", "inactiva", "mantenimiento"):
        conn.close()
        raise HTTPException(status_code=400, detail="Estado invalido")
    updates, params = [], []
    for field in ("name", "description", "status", "capacity_m3h"):
        value = getattr(payload, field)
        if value is not None:
            updates.append(f"{field} = ?")
            params.append(value)
    if updates:
        updates.append("updated_at = ?")
        params.append(datetime.now().isoformat(timespec="seconds"))
        params.append(line_id)
        cursor.execute(f"UPDATE production_lines SET {', '.join(updates)} WHERE id = ?", params)
        action = "linea_produccion_estado" if payload.status == "mantenimiento" else "linea_produccion_edicion"
        record_audit_log(
            usuario=current_user["sub"], rol=current_user["role"],
            accion=action,
            detalle=audit_detail({"linea_id": line_id, "cambios": payload.dict(exclude_none=True)}),
            ip=get_client_ip(request), resultado="exitoso", conn=conn
        )
    conn.commit()
    updated = cursor.execute("SELECT * FROM production_lines WHERE id = ?", (line_id,)).fetchone()
    conn.close()
    return dict(updated)

@app.delete("/api/production-lines/{line_id}")
def delete_production_line(line_id: int, request: Request, current_user: dict = Depends(check_role(["superusuario"]))):
    conn = get_db_connection()
    cursor = conn.cursor()
    active = cursor.execute("SELECT COUNT(*) AS total FROM sensors WHERE production_line_id = ? AND status = 'activo'", (line_id,)).fetchone()["total"]
    if active:
        conn.close()
        raise HTTPException(status_code=400, detail="No se puede eliminar una linea con puntos de muestreo activos")
    row = cursor.execute("SELECT name FROM production_lines WHERE id = ?", (line_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Linea no encontrada")
    cursor.execute("DELETE FROM production_lines WHERE id = ?", (line_id,))
    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="linea_produccion_eliminacion",
        detalle=audit_detail({"linea_id": line_id, "nombre": row["name"]}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    conn.close()
    return {"message": "Linea eliminada"}

@app.get("/api/sensors")
def get_sensors(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    rows = conn.execute("""
        SELECT s.*, pl.name AS production_line_name,
          (SELECT MAX(sm.maintenance_date) FROM sensor_maintenance sm WHERE sm.sensor_id = s.id) AS last_maintenance
        FROM sensors s
        LEFT JOIN production_lines pl ON pl.id = s.production_line_id
        ORDER BY s.sampling_point, s.sensor_type
    """).fetchall()
    conn.close()
    return [sensor_health(dict(r)) for r in rows]

@app.post("/api/sensors")
def create_sensor(payload: SensorCreate, request: Request, current_user: dict = Depends(check_role(["superusuario"]))):
    parse_date(payload.installation_date)
    if payload.sensor_type not in ("pH", "Temperatura", "TDS", "OD"):
        raise HTTPException(status_code=400, detail="Tipo de sensor invalido")
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("""
            INSERT INTO sensors (
                sensor_id, sensor_type, sampling_point, production_line_id,
                installation_date, useful_life_days, maintenance_threshold_days
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            payload.sensor_id, payload.sensor_type, payload.sampling_point,
            payload.production_line_id, payload.installation_date,
            payload.useful_life_days, payload.maintenance_threshold_days
        ))
        record_audit_log(
            usuario=current_user["sub"], rol=current_user["role"],
            accion="sensor_creacion",
            detalle=audit_detail({"sensor": payload.sensor_id, "tipo": payload.sensor_type}),
            ip=get_client_ip(request), resultado="exitoso", conn=conn
        )
        conn.commit()
        row = cursor.execute("SELECT * FROM sensors WHERE id = ?", (cursor.lastrowid,)).fetchone()
        conn.close()
        return dict(row)
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Ya existe un sensor con ese ID")

@app.put("/api/sensors/{sensor_pk}")
def update_sensor(sensor_pk: int, payload: SensorUpdate, request: Request, current_user: dict = Depends(check_role(["superusuario"]))):
    conn = get_db_connection()
    cursor = conn.cursor()
    if not cursor.execute("SELECT id FROM sensors WHERE id = ?", (sensor_pk,)).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Sensor no encontrado")
    updates, params = [], []
    for field in ("sensor_type", "sampling_point", "production_line_id", "installation_date", "useful_life_days", "maintenance_threshold_days", "status"):
        value = getattr(payload, field)
        if value is not None:
            if field == "installation_date":
                parse_date(value)
            updates.append(f"{field} = ?")
            params.append(value)
    if updates:
        updates.append("updated_at = ?")
        params.append(datetime.now().isoformat(timespec="seconds"))
        params.append(sensor_pk)
        cursor.execute(f"UPDATE sensors SET {', '.join(updates)} WHERE id = ?", params)
        record_audit_log(
            usuario=current_user["sub"], rol=current_user["role"],
            accion="configuracion_umbrales",
            detalle=audit_detail({"sensor_id": sensor_pk, "cambios": payload.dict(exclude_none=True)}),
            ip=get_client_ip(request), resultado="exitoso", conn=conn
        )
    conn.commit()
    row = cursor.execute("SELECT * FROM sensors WHERE id = ?", (sensor_pk,)).fetchone()
    conn.close()
    return dict(row)

@app.post("/api/sensors/{sensor_pk}/maintenance")
def register_sensor_maintenance(sensor_pk: int, payload: MaintenanceCreate, request: Request, current_user: dict = Depends(check_role(["superusuario"]))):
    parse_date(payload.maintenance_date)
    conn = get_db_connection()
    cursor = conn.cursor()
    sensor = cursor.execute("SELECT sensor_id FROM sensors WHERE id = ?", (sensor_pk,)).fetchone()
    if not sensor:
        conn.close()
        raise HTTPException(status_code=404, detail="Sensor no encontrado")
    cursor.execute("""
        INSERT INTO sensor_maintenance (sensor_id, maintenance_date, technician, observations, registered_by)
        VALUES (?, ?, ?, ?, ?)
    """, (sensor_pk, payload.maintenance_date, payload.technician, payload.observations, current_user["sub"]))
    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="sensor_mantenimiento",
        detalle=audit_detail({"sensor": sensor["sensor_id"], "fecha": payload.maintenance_date}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    row = cursor.execute("SELECT * FROM sensor_maintenance WHERE id = ?", (cursor.lastrowid,)).fetchone()
    conn.close()
    return dict(row)

@app.get("/api/turbidity-impact/active")
def get_active_turbidity_impact(current_user: dict = Depends(check_role(["administrativo", "gerente", "superusuario"]))):
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM turbidity_impacts WHERE status = 'activa' ORDER BY created_at DESC LIMIT 1").fetchone()
    conn.close()
    if not row:
        return None
    data = dict(row)
    data["affected_indicators"] = json.loads(data["affected_indicators"])
    return data

@app.post("/api/turbidity-impact/evaluate")
def evaluate_turbidity_impact(payload: TurbidityImpactEvaluate, request: Request, current_user: dict = Depends(check_role(["administrativo", "gerente", "superusuario"]))):
    if not pipeline_available or pipeline is None:
        raise HTTPException(status_code=503, detail="Servicio de modelos no disponible")
    resp = pipeline.evaluar(ph=payload.ph, temp=payload.temp, tds=payload.tds, od=payload.od)
    high_tds = payload.tds >= float(get_setting("high_tds_threshold", "700"))
    if not (resp.anomalia_detectada and high_tds):
        return {"active": False, "message": "No hay condicion sostenida de turbidez alta inferida para ficha ejecutiva"}
    impact = build_turbidity_impact(payload)
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("UPDATE turbidity_impacts SET status = 'revisada', review_observation = COALESCE(review_observation, 'Cerrada por nueva evaluacion') WHERE status = 'activa'")
    cursor.execute("""
        INSERT INTO turbidity_impacts (
            ph, temp, tds, od, estimated_coagulant_min, estimated_coagulant_max,
            increase_percent, monthly_extra_cost, affected_indicators
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        payload.ph, payload.temp, payload.tds, payload.od,
        impact["estimated_coagulant_min"], impact["estimated_coagulant_max"],
        impact["increase_percent"], impact["monthly_extra_cost"],
        json.dumps(impact["affected_indicators"], ensure_ascii=False)
    ))
    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="alerta_turbidez_alta",
        detalle=audit_detail({"tds": payload.tds, "indicadores": impact["affected_indicators"]}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    row = cursor.execute("SELECT * FROM turbidity_impacts WHERE id = ?", (cursor.lastrowid,)).fetchone()
    conn.close()
    data = dict(row)
    data["affected_indicators"] = json.loads(data["affected_indicators"])
    data["active"] = True
    return data

@app.post("/api/turbidity-impact/{impact_id}/review")
def review_turbidity_impact(impact_id: int, payload: TurbidityImpactReview, request: Request, current_user: dict = Depends(check_role(["gerente", "superusuario", "administrativo"]))):
    conn = get_db_connection()
    cursor = conn.cursor()
    row = cursor.execute("SELECT id FROM turbidity_impacts WHERE id = ?", (impact_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Ficha no encontrada")
    now = datetime.now().isoformat(timespec="seconds")
    cursor.execute("""
        UPDATE turbidity_impacts
        SET status = 'revisada', reviewed_by = ?, reviewed_at = ?, review_observation = ?
        WHERE id = ?
    """, (current_user["sub"], now, payload.observation or "", impact_id))
    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="alerta_turbidez_revisada",
        detalle=audit_detail({"impacto_id": impact_id, "observacion": payload.observation}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    conn.close()
    return {"message": "Ficha marcada como revisada"}

@app.get("/api/sessions")
def get_sessions_list(status: str = "all", current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    if status == "all":
        rows = conn.execute("""
            SELECT ts.*, op.name AS operator_name, op.shift
            FROM treatment_sessions ts
            JOIN operators op ON op.id = ts.operator_id
            ORDER BY ts.opened_at DESC
        """).fetchall()
    else:
        rows = conn.execute("""
            SELECT ts.*, op.name AS operator_name, op.shift
            FROM treatment_sessions ts
            JOIN operators op ON op.id = ts.operator_id
            WHERE ts.status = ?
            ORDER BY ts.opened_at DESC
        """, (status,)).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.get("/api/sessions/history")
def get_sessions_history(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    rows = conn.execute("""
        SELECT
          ts.id, ts.mode, ts.status,
          ts.pre_ph, ts.pre_tds, ts.pre_do, ts.pre_temperature,
          ts.post_ph, ts.post_tds, ts.post_do, ts.post_temperature,
          ts.is_optimal, ts.opened_at, ts.closed_at,
          op.name AS operator_name,
          c_coag.name AS coagulant_name,
          de_coag.dose_mgl AS coagulant_dose_mgl,
          c_floc.name AS flocculant_name,
          de_floc.dose_mgl AS flocculant_dose_mgl
        FROM treatment_sessions ts
        JOIN operators op ON op.id = ts.operator_id
        LEFT JOIN dosing_events de_coag ON de_coag.session_id = ts.id
          AND de_coag.dose_order = (
            SELECT MAX(d2.dose_order) FROM dosing_events d2
            JOIN chemicals c2 ON c2.id = d2.chemical_id
            WHERE d2.session_id = ts.id AND c2.type = 'coagulant'
          )
        LEFT JOIN chemicals c_coag ON c_coag.id = de_coag.chemical_id
        LEFT JOIN dosing_events de_floc ON de_floc.session_id = ts.id
          AND de_floc.dose_order = (
            SELECT MAX(d3.dose_order) FROM dosing_events d3
            JOIN chemicals c3 ON c3.id = d3.chemical_id
            WHERE d3.session_id = ts.id AND c3.type = 'flocculant'
          )
        LEFT JOIN chemicals c_floc ON c_floc.id = de_floc.chemical_id
        ORDER BY ts.opened_at DESC
    """).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.get("/api/sessions/stats")
def get_sessions_stats(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    row = conn.execute("""
        SELECT
          (SELECT COUNT(*) FROM treatment_sessions)                              AS total_sessions,
          (SELECT COUNT(*) FROM treatment_sessions WHERE status = 'open')        AS open_sessions,
          (SELECT COUNT(*) FROM treatment_sessions WHERE is_optimal = 1)         AS optimal_sessions,
          (SELECT COUNT(*) FROM treatment_sessions WHERE is_optimal = 0)         AS non_optimal_sessions,
          (SELECT COUNT(*) FROM dosing_events)                                   AS total_dosing_events,
          (SELECT ROUND(AVG(pre_ph), 2) FROM treatment_sessions)                 AS avg_pre_ph,
          (SELECT ROUND(AVG(pre_temperature), 2) FROM treatment_sessions)        AS avg_pre_temp
    """).fetchone()
    conn.close()
    return dict(row) if row else {}

@app.get("/api/sessions/{id}")
def get_session_by_id(id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    session_row = conn.execute("""
        SELECT ts.*, op.name AS operator_name, op.shift
        FROM treatment_sessions ts
        JOIN operators op ON op.id = ts.operator_id
        WHERE ts.id = ?
    """, (id,)).fetchone()
    
    if not session_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Sesión no encontrada")
        
    session = dict(session_row)
    
    dosing_rows = conn.execute("""
        SELECT de.*, c.name AS chemical_name, c.type AS chemical_type, c.unit
        FROM dosing_events de
        JOIN chemicals c ON c.id = de.chemical_id
        WHERE de.session_id = ?
        ORDER BY de.dose_order, de.applied_at
    """, (id,)).fetchall()
    
    session["dosing"] = [dict(r) for r in dosing_rows]
    conn.close()
    return session

@app.post("/api/sessions/open")
def open_session(operator_id: int, pre_ph: float, pre_tds: float, pre_do: float, pre_temp: float, mode: str = "manual", current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO treatment_sessions (operator_id, pre_ph, pre_tds, pre_do, pre_temperature, mode)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (operator_id, pre_ph, pre_tds, pre_do, pre_temp, mode))
    conn.commit()
    new_id = cursor.lastrowid
    conn.close()
    return {"id": new_id, "message": "Sesión iniciada correctamente"}

@app.post("/api/sessions/close")
def close_session_endpoint(session_id: int, post_ph: float, post_tds: float, post_do: float, post_temp: float, is_optimal: int, notes: Optional[str] = None, request: Request = None, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        UPDATE treatment_sessions SET
           post_ph = ?, post_tds = ?, post_do = ?, post_temperature = ?,
           is_optimal = ?, operator_notes = ?,
           status = 'closed', closed_at = datetime('now')
        WHERE id = ?
    """, (post_ph, post_tds, post_do, post_temp, is_optimal, notes, session_id))

    # Update related ticket status
    ticket = cursor.execute("SELECT id, status FROM incidence_tickets WHERE session_id = ?", (session_id,)).fetchone()
    now = datetime.now().isoformat(timespec="seconds")
    if ticket:
        ticket_status = "cerrado" if is_optimal == 1 else "seguimiento"
        cursor.execute("""
            UPDATE incidence_tickets SET status = ?, closed_at = ?, updated_at = ?
            WHERE session_id = ?
        """, (ticket_status, now, now, session_id))

    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="dosificacion_cierre",
        detalle=audit_detail({"session_id": session_id, "is_optimal": is_optimal}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    conn.close()
    return {"message": "Sesion finalizada correctamente"}

@app.post("/api/sessions/start-transaction")
def start_treatment_session_transaction(
    operator_id: int, pre_ph: float, pre_tds: float, pre_do: float, pre_temp: float, mode: str = "manual",
    coagulant_name: Optional[str] = None, coagulant_dose: Optional[float] = None,
    flocculant_name: Optional[str] = None, flocculant_dose: Optional[float] = None,
    request: Request = None, current_user: dict = Depends(get_current_user)
):
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute("BEGIN TRANSACTION")
        
        # 1. Open Session
        cursor.execute("""
            INSERT INTO treatment_sessions (operator_id, pre_ph, pre_tds, pre_do, pre_temperature, mode)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (operator_id, pre_ph, pre_tds, pre_do, pre_temp, mode))
        session_id = cursor.lastrowid
        
        # 2. Add Coagulant
        if coagulant_name and coagulant_dose and coagulant_dose > 0:
            c_row = cursor.execute("SELECT id FROM chemicals WHERE LOWER(name) = LOWER(?) LIMIT 1", (coagulant_name,)).fetchone()
            coag_id = c_row["id"] if c_row else 1
            cursor.execute("""
                INSERT INTO dosing_events (session_id, chemical_id, dose_mgl, dose_order)
                VALUES (?, ?, ?, 1)
            """, (session_id, coag_id, coagulant_dose))
            
        # 3. Add Flocculant
        if flocculant_name and flocculant_dose and flocculant_dose > 0:
            f_row = cursor.execute("SELECT id FROM chemicals WHERE LOWER(name) = LOWER(?) LIMIT 1", (flocculant_name,)).fetchone()
            floc_id = f_row["id"] if f_row else 6
            cursor.execute("""
                INSERT INTO dosing_events (session_id, chemical_id, dose_mgl, dose_order)
                VALUES (?, ?, ?, 2)
            """, (session_id, floc_id, flocculant_dose))
        
        # 4. Create traceable ticket for this dosing cycle
        ticket_number = create_ticket_for_session(
            conn=conn, session_id=session_id, current_user=current_user,
            sampling_point="Punto General", production_line="Linea General",
            pre_ph=pre_ph, pre_tds=pre_tds, pre_do=pre_do, pre_temp=pre_temp,
            recommended_coagulant_name=coagulant_name if mode == "inteligente" else None,
            recommended_coagulant_dose=coagulant_dose if mode == "inteligente" else None,
            recommended_flocculant_name=flocculant_name if mode == "inteligente" else None,
            recommended_flocculant_dose=flocculant_dose if mode == "inteligente" else None,
            applied_coagulant_name=coagulant_name, applied_coagulant_dose=coagulant_dose,
            applied_flocculant_name=flocculant_name, applied_flocculant_dose=flocculant_dose,
        )
        record_audit_log(
            usuario=current_user["sub"], rol=current_user["role"],
            accion="dosificacion_inicio",
            detalle=audit_detail({"session_id": session_id, "ticket": ticket_number, "mode": mode}),
            ip=get_client_ip(request), resultado="exitoso", conn=conn
        )
        cursor.execute("COMMIT")
        conn.close()
        return {"id": session_id, "ticket": ticket_number, "message": "Ciclo de dosificacion iniciado correctamente"}
    except Exception as e:
        cursor.execute("ROLLBACK")
        conn.close()
        raise HTTPException(status_code=500, detail=f"Error al abrir ciclo de dosificacion: {str(e)}")

@app.post("/api/sessions/{id}/dosing")
def add_dosing_event(id: int, chemical_id: int, dose_mgl: float, notes: Optional[str] = None, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Determine dose order
    order_row = cursor.execute("SELECT COALESCE(MAX(dose_order), 0) + 1 AS next_order FROM dosing_events WHERE session_id = ?", (id,)).fetchone()
    next_order = order_row["next_order"]
    
    cursor.execute("""
        INSERT INTO dosing_events (session_id, chemical_id, dose_mgl, dose_order, notes)
        VALUES (?, ?, ?, ?, ?)
    """, (id, chemical_id, dose_mgl, next_order, notes))
    conn.commit()
    new_id = cursor.lastrowid
    conn.close()
    return {"id": new_id, "message": "Dosificación agregada correctamente"}

@app.get("/api/ml/training-data")
def get_ml_training_data(current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    # Execute query that replicates the View in schema.js
    rows = conn.execute("""
        SELECT
            ts.id                 AS session_id,
            ts.mode,
            ts.pre_ph,
            ts.pre_tds,
            ts.pre_do,
            ts.pre_temperature,
            c_coag.name           AS coagulant_name,
            de_coag.dose_mgl      AS coagulant_dose_mgl,
            c_floc.name           AS flocculant_name,
            de_floc.dose_mgl      AS flocculant_dose_mgl,
            ts.post_ph,
            ts.post_tds,
            ts.post_do,
            ts.post_temperature,
            ts.is_optimal,
            ts.opened_at,
            ts.closed_at,
            op.name               AS operator_name,
            op.shift
        FROM treatment_sessions ts
        JOIN operators op ON op.id = ts.operator_id
        LEFT JOIN dosing_events de_coag ON de_coag.session_id = ts.id
            AND de_coag.dose_order = (
              SELECT MAX(d2.dose_order) FROM dosing_events d2
              JOIN chemicals c2 ON c2.id = d2.chemical_id
              WHERE d2.session_id = ts.id AND c2.type = 'coagulant'
            )
        LEFT JOIN chemicals c_coag ON c_coag.id = de_coag.chemical_id
        LEFT JOIN dosing_events de_floc ON de_floc.session_id = ts.id
            AND de_floc.dose_order = (
              SELECT MAX(d3.dose_order) FROM dosing_events d3
              JOIN chemicals c3 ON c3.id = d3.chemical_id
              WHERE d3.session_id = ts.id AND c3.type = 'flocculant'
            )
        LEFT JOIN chemicals c_floc ON c_floc.id = de_floc.chemical_id
        WHERE ts.status = 'closed'
        ORDER BY ts.closed_at
    """).fetchall()
    conn.close()
    return [dict(r) for r in rows]

# ═══════════════════════════════════════════════════════════════════════
# ML PIPELINE INTEGRATION ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/predict")
def predict_dosing(payload: PredictInput, request: Request = None, current_user: dict = Depends(get_current_user)):
    """Runs the unified Claritech Python ML pipeline to obtain dosing recommendations, anomalies, and water potability."""
    if not pipeline_available or pipeline is None:
        raise HTTPException(
            status_code=503, 
            detail="Servicio de Modelos de Inteligencia Artificial temporalmente no disponible"
        )
    try:
        resp = pipeline.evaluar(
            ph=payload.ph,
            temp=payload.temp,
            tds=payload.tds,
            od=payload.od
        )
        
        tree_label = {
            "PAC": "Policloruro de Aluminio (PAC)",
            "Sulfato_Aluminio": "Sulfato de Aluminio",
            "Cloruro_Ferrico": "Cloruro Férrico",
            "PAC_Aeracion": "PAC + Aireación"
        }.get(resp.coagulante, resp.coagulante)
        
        floc_label = {
            "PAM_anionico": "PAM Aniónico (Poliacrilamida)",
            "PAM_cationico": "PAM Catiónico",
            "PAM": "PAM No Iónico"
        }.get(resp.floculante, resp.floculante)

        # Audit log if anomaly detected
        if resp.anomalia_detectada:
            record_audit_log(
                usuario=current_user["sub"], rol=current_user["role"],
                accion="alerta_anomalia",
                detalle=audit_detail({
                    "nivel": resp.nivel_alerta_anomalia,
                    "variables": resp.variables_sospechosas,
                    "error_reconstruccion": float(resp.error_reconstruccion)
                }),
                ip=get_client_ip(request), resultado="exitoso"
            )
            if payload.tds >= float(get_setting("high_tds_threshold", "700")):
                impact_payload = TurbidityImpactEvaluate(
                    ph=payload.ph, temp=payload.temp, tds=payload.tds, od=payload.od
                )
                impact = build_turbidity_impact(impact_payload)
                conn = get_db_connection()
                active = conn.execute("SELECT id FROM turbidity_impacts WHERE status = 'activa' LIMIT 1").fetchone()
                if not active:
                    conn.execute("""
                        INSERT INTO turbidity_impacts (
                            ph, temp, tds, od, estimated_coagulant_min, estimated_coagulant_max,
                            increase_percent, monthly_extra_cost, affected_indicators
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (
                        payload.ph, payload.temp, payload.tds, payload.od,
                        impact["estimated_coagulant_min"], impact["estimated_coagulant_max"],
                        impact["increase_percent"], impact["monthly_extra_cost"],
                        json.dumps(impact["affected_indicators"], ensure_ascii=False)
                    ))
                    record_audit_log(
                        usuario=current_user["sub"], rol=current_user["role"],
                        accion="alerta_turbidez_alta",
                        detalle=audit_detail({"tds": payload.tds, "origen": "predict"}),
                        ip=get_client_ip(request), resultado="exitoso", conn=conn
                    )
                    conn.commit()
                conn.close()

        result = {
            "tree": {
                "coagulante": resp.coagulante,
                "coagulanteLabel": tree_label,
                "dosisCoag": float(resp.dosis_coagulante_mg_L),
                "floculante": resp.floculante,
                "floculanteLabel": floc_label,
                "dosisFloc": float(resp.dosis_floculante_mg_L),
                "confianza": resp.confianza_arbol,
                "alertaPh": resp.alerta_ph,
                "alertaOd": resp.alerta_od
            },
            "mlp": {
                "coagulante": resp.coagulante,
                "coagulanteLabel": tree_label,
                "dosisCoag": float(resp.dosis_coagulante_mg_L),
                "floculante": resp.floculante,
                "floculanteLabel": floc_label,
                "dosisFloc": float(resp.dosis_floculante_mg_L),
                "fuente": resp.fuente,
                "pesoMlp": float(resp.peso_mlp),
                "pesoArbol": float(resp.peso_arbol),
                "nMuestrasReales": int(resp.n_muestras_reales),
                "mlpActivo": resp.peso_mlp > 0
            },
            "potabilidad": {
                "es_potable": bool(resp.es_potable),
                "probabilidad_potable": float(resp.probabilidad_potable),
                "mensaje_potabilidad": resp.mensaje_potabilidad
            },
            "anomalia": {
                "anomalia_detectada": bool(resp.anomalia_detectada),
                "nivel_alerta_anomalia": resp.nivel_alerta_anomalia,
                "variables_sospechosas": resp.variables_sospechosas,
                "error_reconstruccion": float(resp.error_reconstruccion),
                "umbral_anomalia": float(resp.umbral_anomalia),
                "mensaje_anomalia": resp.mensaje_anomalia
            }
        }
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error en inferencia de modelos: {str(e)}")

@app.post("/api/ml/feedback")
def record_jarra_feedback(payload: JarraInput, request: Request = None, current_user: dict = Depends(get_current_user)):
    """Registers a jarra test, training the MLP model in online mode (partial_fit)."""
    if not pipeline_available or pipeline is None:
        raise HTTPException(
            status_code=503, 
            detail="Servicio de Modelos de Inteligencia Artificial temporalmente no disponible"
        )
    try:
        datos = DatosJarra(
            ph_inicial=payload.ph_inicial,
            temp_inicial=payload.temp_inicial,
            tds_inicial=payload.tds_inicial,
            od_inicial=payload.od_inicial,
            dosis_coag_aplicada=payload.coagulante_usado,
            dosis_floc_aplicada=payload.floculante_usado,
            ph_final=payload.ph_final,
            temp_final=payload.temp_final,
            tds_final=payload.tds_final,
            od_final=payload.od_final,
            resultado_exitoso=payload.resultado_exitoso
        )
        
        resp = pipeline.registrar_jarra(datos)
        record_audit_log(
            usuario=current_user["sub"], rol=current_user["role"],
            accion="prueba_jarras",
            detalle=audit_detail({"resultado_exitoso": payload.resultado_exitoso}),
            ip=get_client_ip(request), resultado="exitoso"
        )
        return {"message": "Prueba de jarras registrada. Red Neuronal MLP re-entrenada con éxito."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al registrar prueba de jarras: {str(e)}")

# ═══════════════════════════════════════════════════════════════════════
# AUDIT LOG ENDPOINTS (Phase 2)
# ═══════════════════════════════════════════════════════════════════════

def _audit_log_filters(usuario, accion, resultado, desde, hasta):
    conditions, params = [], []
    if usuario:
        conditions.append("usuario = ?"); params.append(usuario)
    if accion:
        conditions.append("accion = ?"); params.append(accion)
    if resultado:
        conditions.append("resultado = ?"); params.append(resultado)
    if desde:
        conditions.append("timestamp >= ?"); params.append(desde)
    if hasta:
        conditions.append("timestamp <= ?"); params.append(hasta)
    return " AND ".join(conditions) if conditions else "1=1", params

@app.get("/api/audit-logs/count")
def count_audit_logs(
    usuario: Optional[str] = None,
    accion: Optional[str] = None,
    resultado: Optional[str] = None,
    desde: Optional[str] = None,
    hasta: Optional[str] = None,
    current_user: dict = Depends(check_role(["superusuario"]))
):
    conn = get_db_connection()
    where, params = _audit_log_filters(usuario, accion, resultado, desde, hasta)
    row = conn.execute(f"SELECT COUNT(*) AS total FROM audit_logs WHERE {where}", params).fetchone()
    conn.close()
    return {"total": row["total"]}

@app.get("/api/audit-logs", response_model=List[AuditLogResponse])
def get_audit_logs(
    limit: int = Query(100, le=500),
    offset: int = Query(0, ge=0),
    usuario: Optional[str] = None,
    accion: Optional[str] = None,
    resultado: Optional[str] = None,
    desde: Optional[str] = None,
    hasta: Optional[str] = None,
    current_user: dict = Depends(check_role(["superusuario"]))
):
    conn = get_db_connection()
    where, params = _audit_log_filters(usuario, accion, resultado, desde, hasta)
    rows = conn.execute(f"""
        SELECT * FROM audit_logs WHERE {where}
        ORDER BY timestamp DESC LIMIT ? OFFSET ?
    """, (*params, limit, offset)).fetchall()
    conn.close()
    return [dict(r) for r in rows]

# ═══════════════════════════════════════════════════════════════════════
# TICKET ENDPOINTS (Phase 2)
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/tickets")
def create_ticket_manual(
    payload: TicketCreate,
    request: Request,
    current_user: dict = Depends(get_current_user)
):
    conn = get_db_connection()
    cursor = conn.cursor()
    now = datetime.now().isoformat(timespec="seconds")
    cursor.execute("""
        INSERT INTO incidence_tickets (
            session_id, created_at, operator_username, operator_name, operator_role,
            sampling_point, production_line, action_taken, observations, status,
            active_alerts, updated_at
        ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'abierto', '[]', ?)
    """, (
        now, current_user["sub"], current_user.get("name", current_user["sub"]),
        current_user["role"], payload.sampling_point or "Punto General",
        payload.production_line or "Linea General",
        payload.action_taken or "Reporte manual", payload.observations or "",
        now
    ))
    ticket_id = cursor.lastrowid
    year = str(now)[:4]
    ticket_number = f"CLT-{year}-{ticket_id:04d}"
    cursor.execute("UPDATE incidence_tickets SET ticket_number = ? WHERE id = ?", (ticket_number, ticket_id))
    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="ticket_creacion",
        detalle=audit_detail({"ticket": ticket_number, "accion": payload.action_taken}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    row = cursor.execute("SELECT * FROM incidence_tickets WHERE id = ?", (ticket_id,)).fetchone()
    conn.close()
    return dict(row)

@app.get("/api/tickets")
def get_tickets(
    limit: int = Query(100, le=500),
    offset: int = Query(0, ge=0),
    status: Optional[str] = None,
    operator: Optional[str] = None,
    sampling_point: Optional[str] = None,
    desde: Optional[str] = None,
    hasta: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    conn = get_db_connection()
    conditions = []
    params = []
    role = current_user["role"]
    username = current_user["sub"]

    if role == "operativo":
        conditions.append("operator_username = ?")
        params.append(username)
    if status:
        conditions.append("status = ?")
        params.append(status)
    if operator:
        conditions.append("operator_username = ?")
        params.append(operator)
    if sampling_point:
        conditions.append("sampling_point = ?")
        params.append(sampling_point)
    if desde:
        conditions.append("created_at >= ?")
        params.append(desde)
    if hasta:
        conditions.append("created_at <= ?")
        params.append(hasta)

    where = " AND ".join(conditions) if conditions else "1=1"
    rows = conn.execute(f"""
        SELECT * FROM incidence_tickets WHERE {where}
        ORDER BY created_at DESC LIMIT ? OFFSET ?
    """, (*params, limit, offset)).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.get("/api/tickets/{ticket_id}")
def get_ticket(ticket_id: int, current_user: dict = Depends(get_current_user)):
    conn = get_db_connection()
    row = conn.execute("SELECT * FROM incidence_tickets WHERE id = ?", (ticket_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    ticket = dict(row)
    obs_rows = conn.execute("""
        SELECT * FROM ticket_observations WHERE ticket_id = ?
        ORDER BY created_at ASC
    """, (ticket_id,)).fetchall()
    ticket["observaciones"] = [dict(r) for r in obs_rows]
    conn.close()
    return ticket

@app.post("/api/tickets/{ticket_id}/observations")
def add_ticket_observation(
    ticket_id: int,
    payload: TicketObservationCreate,
    request: Request,
    current_user: dict = Depends(get_current_user)
):
    conn = get_db_connection()
    cursor = conn.cursor()
    ticket = cursor.execute("SELECT id, status FROM incidence_tickets WHERE id = ?", (ticket_id,)).fetchone()
    if not ticket:
        conn.close()
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    cursor.execute("""
        INSERT INTO ticket_observations (ticket_id, author_username, author_name, author_role, note)
        VALUES (?, ?, ?, ?, ?)
    """, (ticket_id, current_user["sub"], current_user.get("name", current_user["sub"]),
          current_user["role"], payload.note))

    now = datetime.now().isoformat(timespec="seconds")
    if ticket["status"] == "abierto":
        cursor.execute("UPDATE incidence_tickets SET updated_at = ?, status = 'seguimiento' WHERE id = ?", (now, ticket_id))
    else:
        cursor.execute("UPDATE incidence_tickets SET updated_at = ? WHERE id = ?", (now, ticket_id))

    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="ticket_observacion",
        detalle=audit_detail({"ticket_id": ticket_id}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    new_id = cursor.lastrowid
    row = cursor.execute("SELECT * FROM ticket_observations WHERE id = ?", (new_id,)).fetchone()
    conn.close()
    return dict(row)

@app.put("/api/tickets/{ticket_id}/status")
def update_ticket_status(
    ticket_id: int,
    payload: TicketStatusUpdate,
    request: Request,
    current_user: dict = Depends(get_current_user)
):
    if payload.status not in ("abierto", "cerrado", "seguimiento"):
        raise HTTPException(status_code=400, detail="Estado invalido. Use: abierto, cerrado, seguimiento")

    conn = get_db_connection()
    cursor = conn.cursor()
    ticket = cursor.execute("SELECT * FROM incidence_tickets WHERE id = ?", (ticket_id,)).fetchone()
    if not ticket:
        conn.close()
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    data = dict(ticket)
    now = datetime.now().isoformat(timespec="seconds")
    closed = now if payload.status == "cerrado" else data.get("closed_at")

    cursor.execute("""
        UPDATE incidence_tickets SET status = ?, updated_at = ?, closed_at = ? WHERE id = ?
    """, (payload.status, now, closed, ticket_id))

    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="ticket_estado",
        detalle=audit_detail({
            "ticket_id": ticket_id, "ticket_number": data.get("ticket_number"),
            "anterior": data["status"], "nuevo": payload.status
        }),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    updated = cursor.execute("SELECT * FROM incidence_tickets WHERE id = ?", (ticket_id,)).fetchone()
    conn.close()
    return dict(updated)

@app.delete("/api/tickets/{ticket_id}")
def delete_ticket(ticket_id: int, request: Request, current_user: dict = Depends(check_role(["gerente", "superusuario"]))):
    conn = get_db_connection()
    cursor = conn.cursor()
    ticket = cursor.execute("SELECT ticket_number FROM incidence_tickets WHERE id = ?", (ticket_id,)).fetchone()
    if not ticket:
        conn.close()
        raise HTTPException(status_code=404, detail="Ticket no encontrado")

    cursor.execute("DELETE FROM ticket_observations WHERE ticket_id = ?", (ticket_id,))
    cursor.execute("DELETE FROM incidence_tickets WHERE id = ?", (ticket_id,))
    record_audit_log(
        usuario=current_user["sub"], rol=current_user["role"],
        accion="ticket_eliminacion",
        detalle=audit_detail({"ticket_id": ticket_id, "ticket_number": ticket["ticket_number"]}),
        ip=get_client_ip(request), resultado="exitoso", conn=conn
    )
    conn.commit()
    conn.close()
    return {"message": f"Ticket {ticket['ticket_number']} eliminado"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
