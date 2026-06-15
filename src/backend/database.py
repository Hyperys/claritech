import os
import sqlite3
import bcrypt
import uuid
from datetime import datetime

DATABASE_FILE = "claritech.db"

def get_db_connection():
    """Returns a connection to the SQLite database with WAL and Foreign Keys enabled."""
    conn = sqlite3.connect(DATABASE_FILE)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.row_factory = sqlite3.Row
    return conn

def record_audit_log(
    usuario: str,
    rol: str,
    accion: str,
    detalle: str = "",
    ip: str = "",
    resultado: str = "exitoso",
    conn: sqlite3.Connection | None = None
):
    """Writes an immutable audit event. Audit failures must not break operations."""
    owns_connection = conn is None
    db = conn or get_db_connection()
    try:
        db.execute("""
            INSERT INTO audit_logs (id_log, timestamp, usuario, rol, accion, detalle, ip, resultado)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            str(uuid.uuid4()),
            datetime.now().isoformat(timespec="seconds"),
            usuario or "desconocido",
            rol or "desconocido",
            accion,
            detalle or "",
            ip or "",
            resultado
        ))
        if owns_connection:
            db.commit()
    except Exception as exc:
        print(f"Advertencia: no se pudo escribir auditoria: {exc}")
    finally:
        if owns_connection:
            db.close()

def create_ticket_for_session(
    conn: sqlite3.Connection,
    session_id: int,
    current_user: dict,
    sampling_point: str = "Punto General",
    production_line: str = "Linea General",
    pre_ph: float | None = None,
    pre_tds: float | None = None,
    pre_do: float | None = None,
    pre_temp: float | None = None,
    recommended_coagulant_name: str | None = None,
    recommended_coagulant_dose: float | None = None,
    recommended_flocculant_name: str | None = None,
    recommended_flocculant_dose: float | None = None,
    applied_coagulant_name: str | None = None,
    applied_coagulant_dose: float | None = None,
    applied_flocculant_name: str | None = None,
    applied_flocculant_dose: float | None = None,
    action_taken: str = "Dosificacion aplicada",
    observations: str | None = None,
    active_alerts: str | None = None,
    created_at: str | None = None,
):
    """Creates a traceable incident ticket for a treatment session."""
    cursor = conn.cursor()
    timestamp = created_at or datetime.now().isoformat(timespec="seconds")
    alerts_text = active_alerts or "[]"

    cursor.execute("""
        INSERT INTO incidence_tickets (
            ticket_number, session_id, created_at, operator_username, operator_name, operator_role,
            sampling_point, production_line, pre_ph, pre_tds, pre_do, pre_temperature,
            recommended_coagulant_name, recommended_coagulant_dose_mgl,
            recommended_flocculant_name, recommended_flocculant_dose_mgl,
            applied_coagulant_name, applied_coagulant_dose_mgl,
            applied_flocculant_name, applied_flocculant_dose_mgl,
            action_taken, observations, status, active_alerts, updated_at
        )
        VALUES (
            NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'abierto', ?, ?
        )
    """, (
        session_id,
        timestamp,
        current_user.get("sub", "desconocido"),
        current_user.get("name") or current_user.get("sub", "Usuario"),
        current_user.get("role", "operativo"),
        sampling_point or "Punto General",
        production_line or "Linea General",
        pre_ph,
        pre_tds,
        pre_do,
        pre_temp,
        recommended_coagulant_name,
        recommended_coagulant_dose,
        recommended_flocculant_name,
        recommended_flocculant_dose,
        applied_coagulant_name,
        applied_coagulant_dose,
        applied_flocculant_name,
        applied_flocculant_dose,
        action_taken or "Dosificacion aplicada",
        observations or "",
        alerts_text,
        timestamp
    ))
    ticket_id = cursor.lastrowid
    year = str(timestamp)[:4] if timestamp else str(datetime.now().year)
    ticket_number = f"CLT-{year}-{ticket_id:04d}"
    cursor.execute(
        "UPDATE incidence_tickets SET ticket_number = ? WHERE id = ?",
        (ticket_number, ticket_id)
    )
    return ticket_number

def params_in_nom_range(ph, tds, od, temp):
    """Returns True when the ticket snapshot is inside the local operational range."""
    try:
        ph_ok = ph is not None and 6.5 <= float(ph) <= 8.5
        tds_ok = tds is not None and float(tds) <= 1000
        od_ok = od is not None and float(od) >= 4.0
        temp_ok = temp is not None and 5.0 <= float(temp) <= 35.0
        return ph_ok and tds_ok and od_ok and temp_ok
    except (TypeError, ValueError):
        return False

def init_db():
    """Creates the database schema and seeds initial data if necessary."""
    conn = get_db_connection()
    cursor = conn.cursor()

    # 1. Operators Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS operators (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        code TEXT UNIQUE NOT NULL,
        shift TEXT,
        created_at TEXT DEFAULT (datetime('now'))
    );
    """)

    # 2. Chemicals Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS chemicals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('coagulant', 'flocculant')),
        unit TEXT NOT NULL DEFAULT 'mg/L',
        notes TEXT
    );
    """)

    # 3. Users Table (New for Phase 1 Auth + Roles)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('operativo', 'administrativo', 'gerente', 'superusuario')),
        plant TEXT,
        failed_attempts INTEGER DEFAULT 0,
        locked_until TEXT,
        status TEXT DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
        created_at TEXT DEFAULT (datetime('now')),
        last_access TEXT
    );
    """)

    # 4. Settings Table (New for configurations)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );
    """)

    # 5. Audit Log Table (Phase 2: immutable traceability)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS audit_logs (
        id_log TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        usuario TEXT NOT NULL,
        rol TEXT NOT NULL,
        accion TEXT NOT NULL,
        detalle TEXT,
        ip TEXT,
        resultado TEXT NOT NULL CHECK(resultado IN ('exitoso', 'fallido', 'bloqueado'))
    );
    """)

    # 5. Treatment Sessions Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS treatment_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operator_id INTEGER NOT NULL REFERENCES operators(id),
        pre_ph REAL NOT NULL,
        pre_tds REAL NOT NULL,
        pre_do REAL NOT NULL,
        pre_temperature REAL NOT NULL,
        mode TEXT NOT NULL DEFAULT 'manual' CHECK(mode IN ('manual', 'inteligente')),
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'closed')),
        post_ph REAL,
        post_tds REAL,
        post_do REAL,
        post_temperature REAL,
        is_optimal INTEGER CHECK(is_optimal IN (0, 1)),
        operator_notes TEXT,
        opened_at TEXT NOT NULL DEFAULT (datetime('now')),
        closed_at TEXT
    );
    """)

    # 6. Dosing Events Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS dosing_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL REFERENCES treatment_sessions(id),
        chemical_id INTEGER NOT NULL REFERENCES chemicals(id),
        dose_mgl REAL NOT NULL,
        dose_order INTEGER NOT NULL DEFAULT 1,
        applied_at TEXT NOT NULL DEFAULT (datetime('now')),
        notes TEXT
    );
    """)

    # 7. Incidence Tickets (Phase 2: ticket-style operational history)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS incidence_tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_number TEXT UNIQUE,
        session_id INTEGER UNIQUE REFERENCES treatment_sessions(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        operator_username TEXT NOT NULL,
        operator_name TEXT NOT NULL,
        operator_role TEXT,
        sampling_point TEXT NOT NULL DEFAULT 'Punto General',
        production_line TEXT NOT NULL DEFAULT 'Linea General',
        pre_ph REAL,
        pre_tds REAL,
        pre_do REAL,
        pre_temperature REAL,
        recommended_coagulant_name TEXT,
        recommended_coagulant_dose_mgl REAL,
        recommended_flocculant_name TEXT,
        recommended_flocculant_dose_mgl REAL,
        applied_coagulant_name TEXT,
        applied_coagulant_dose_mgl REAL,
        applied_flocculant_name TEXT,
        applied_flocculant_dose_mgl REAL,
        action_taken TEXT NOT NULL DEFAULT 'Dosificacion aplicada',
        observations TEXT,
        status TEXT NOT NULL DEFAULT 'abierto' CHECK(status IN ('abierto', 'cerrado', 'seguimiento')),
        active_alerts TEXT NOT NULL DEFAULT '[]',
        closed_at TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS ticket_observations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_id INTEGER NOT NULL REFERENCES incidence_tickets(id),
        author_username TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_role TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS production_lines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa', 'inactiva', 'mantenimiento')),
        capacity_m3h REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS sensors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sensor_id TEXT NOT NULL UNIQUE,
        sensor_type TEXT NOT NULL CHECK(sensor_type IN ('pH', 'Temperatura', 'TDS', 'OD')),
        sampling_point TEXT NOT NULL,
        production_line_id INTEGER REFERENCES production_lines(id),
        installation_date TEXT NOT NULL,
        useful_life_days INTEGER NOT NULL DEFAULT 365,
        maintenance_threshold_days INTEGER NOT NULL DEFAULT 90,
        status TEXT NOT NULL DEFAULT 'activo' CHECK(status IN ('activo', 'inactivo')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS sensor_maintenance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sensor_id INTEGER NOT NULL REFERENCES sensors(id),
        maintenance_date TEXT NOT NULL,
        technician TEXT NOT NULL,
        observations TEXT,
        registered_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS turbidity_impacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        ph REAL NOT NULL,
        temp REAL NOT NULL,
        tds REAL NOT NULL,
        od REAL NOT NULL,
        estimated_coagulant_min REAL NOT NULL,
        estimated_coagulant_max REAL NOT NULL,
        increase_percent REAL NOT NULL,
        monthly_extra_cost REAL NOT NULL,
        affected_indicators TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'activa' CHECK(status IN ('activa', 'revisada')),
        reviewed_by TEXT,
        reviewed_at TEXT,
        review_observation TEXT
    );
    """)

    # -- Indexes --
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_sessions_status ON treatment_sessions(status);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_sessions_operator ON treatment_sessions(operator_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_dosing_session ON dosing_events(session_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_dosing_chemical ON dosing_events(chemical_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_audit_usuario ON audit_logs(usuario);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_audit_accion ON audit_logs(accion);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_audit_resultado ON audit_logs(resultado);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_ticket_number ON incidence_tickets(ticket_number);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_ticket_created_at ON incidence_tickets(created_at);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_ticket_operator ON incidence_tickets(operator_username);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_ticket_sampling_point ON incidence_tickets(sampling_point);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_sensors_line ON sensors(production_line_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_sensor_maintenance_sensor ON sensor_maintenance(sensor_id);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_turbidity_impacts_status ON turbidity_impacts(status);")

    # -- Seeding Chemicals --
    cursor.execute("SELECT COUNT(*) FROM chemicals")
    if cursor.fetchone()[0] == 0:
        chemicals = [
            (1, 'Policloruro de Aluminio (PAC)', 'coagulant', 'mg/L', 'Coagulante primario estándar'),
            (2, 'Sulfato de Aluminio', 'coagulant', 'mg/L', 'Coagulante tradicional'),
            (3, 'Cloruro Férrico', 'coagulant', 'mg/L', 'Excelente para pH alto'),
            (4, 'Sulfato Ferroso', 'coagulant', 'mg/L', 'Coagulante alternativo'),
            (5, 'Sulfato Férrico', 'coagulant', 'mg/L', 'Coagulante férrico estándar'),
            (6, 'PAM Aniónico (Poliacrilamida)', 'flocculant', 'ppm', 'Ayuda de floculación estándar'),
            (7, 'PAM Catiónico', 'flocculant', 'ppm', 'Floculante catiónico pesado'),
            (8, 'PAM No Iónico', 'flocculant', 'ppm', 'Floculante neutro'),
            (9, 'Polietilenimina (PEI)', 'flocculant', 'ppm', 'Floculante sintético'),
            (10, 'Guar Goma', 'flocculant', 'ppm', 'Floculante natural de origen vegetal'),
            (11, 'Almidón Modificado', 'flocculant', 'ppm', 'Floculante orgánico biodegradable')
        ]
        cursor.executemany("INSERT INTO chemicals (id, name, type, unit, notes) VALUES (?, ?, ?, ?, ?)", chemicals)

    # -- Seeding Operators --
    cursor.execute("SELECT COUNT(*) FROM operators")
    if cursor.fetchone()[0] == 0:
        cursor.execute("INSERT INTO operators (name, code, shift) VALUES ('Anna D.', 'OP-01', 'mañana')")

    cursor.execute("SELECT COUNT(*) FROM production_lines")
    if cursor.fetchone()[0] == 0:
        lines = [
            ('Linea A - Captacion Norte', 'Agua cruda desde captacion norte', 'activa', 420.0),
            ('Linea B - Clarificacion', 'Proceso de coagulacion y floculacion', 'activa', 360.0),
            ('Linea C - Distribucion', 'Salida a red despues de desinfeccion', 'mantenimiento', 300.0),
        ]
        cursor.executemany("""
            INSERT INTO production_lines (name, description, status, capacity_m3h)
            VALUES (?, ?, ?, ?)
        """, lines)

    cursor.execute("SELECT COUNT(*) FROM sensors")
    if cursor.fetchone()[0] == 0:
        line_rows = cursor.execute("SELECT id, name FROM production_lines").fetchall()
        line_by_name = {row["name"]: row["id"] for row in line_rows}
        sensors = [
            ('PH-A-001', 'pH', 'Punto 1 - Entrada cruda', line_by_name.get('Linea A - Captacion Norte'), '2026-01-15', 365, 90),
            ('TDS-A-001', 'TDS', 'Punto 1 - Entrada cruda', line_by_name.get('Linea A - Captacion Norte'), '2025-11-22', 365, 75),
            ('TMP-B-002', 'Temperatura', 'Punto 2 - Clarificador', line_by_name.get('Linea B - Clarificacion'), '2026-03-01', 540, 120),
            ('OD-C-003', 'OD', 'Punto 3 - Salida red', line_by_name.get('Linea C - Distribucion'), '2025-09-05', 365, 60),
        ]
        cursor.executemany("""
            INSERT INTO sensors (
                sensor_id, sensor_type, sampling_point, production_line_id,
                installation_date, useful_life_days, maintenance_threshold_days
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """, sensors)

        sensor_rows = cursor.execute("SELECT id, sensor_id FROM sensors").fetchall()
        sensor_by_code = {row["sensor_id"]: row["id"] for row in sensor_rows}
        maintenance = [
            (sensor_by_code.get('PH-A-001'), '2026-05-20', 'Tecnico Claritech', 'Limpieza y calibracion rutinaria', 'seed'),
            (sensor_by_code.get('TMP-B-002'), '2026-04-28', 'Tecnico Claritech', 'Revision visual sin desviaciones', 'seed'),
        ]
        cursor.executemany("""
            INSERT INTO sensor_maintenance (sensor_id, maintenance_date, technician, observations, registered_by)
            VALUES (?, ?, ?, ?, ?)
        """, [row for row in maintenance if row[0] is not None])

    # -- Seeding Settings --
    cursor.execute("SELECT COUNT(*) FROM settings")
    if cursor.fetchone()[0] == 0:
        default_settings = [
            ('session_timeout_minutes', '60'),
            ('max_login_attempts', '5')
        ]
        cursor.executemany("INSERT INTO settings (key, value) VALUES (?, ?)", default_settings)

    # -- Seeding Default Users --
    cursor.execute("SELECT COUNT(*) FROM users")
    if cursor.fetchone()[0] == 0:
        def hash_pw(password):
            return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

        default_users = [
            ('Superusuario Claritech', 'superadmin@claritech.com', 'superadmin', hash_pw('SuperAdmin123'), 'superusuario', 'Planta Central'),
            ('Gerente Altamira', 'gerente@claritech.com', 'gerente1', hash_pw('Gerente123'), 'gerente', 'Altamira-1'),
            ('Administrador Oficina', 'admin@claritech.com', 'admin1', hash_pw('Admin123'), 'administrativo', 'Altamira-1'),
            ('Operador Turno', 'operativo@claritech.com', 'operativo1', hash_pw('Operativo123'), 'operativo', 'Altamira-1')
        ]
        cursor.executemany("""
            INSERT INTO users (name, email, username, password_hash, role, plant)
            VALUES (?, ?, ?, ?, ?, ?)
        """, default_users)

    # -- Backfill existing treatment sessions into ticket history --
    legacy_sessions = cursor.execute("""
        SELECT
          ts.*,
          op.name AS operator_name,
          c_coag.name AS coagulant_name,
          de_coag.dose_mgl AS coagulant_dose_mgl,
          c_floc.name AS flocculant_name,
          de_floc.dose_mgl AS flocculant_dose_mgl
        FROM treatment_sessions ts
        JOIN operators op ON op.id = ts.operator_id
        LEFT JOIN incidence_tickets it ON it.session_id = ts.id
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
        WHERE it.id IS NULL
        ORDER BY ts.opened_at ASC
    """).fetchall()

    for session in legacy_sessions:
        status_value = "abierto"
        if session["status"] == "closed":
            status_value = "cerrado" if session["is_optimal"] == 1 else "seguimiento"

        ticket_number = create_ticket_for_session(
            conn=conn,
            session_id=session["id"],
            current_user={
                "sub": "legacy",
                "name": session["operator_name"] or "Operador historico",
                "role": "operativo"
            },
            sampling_point="Punto General",
            production_line="Linea General",
            pre_ph=session["pre_ph"],
            pre_tds=session["pre_tds"],
            pre_do=session["pre_do"],
            pre_temp=session["pre_temperature"],
            recommended_coagulant_name=session["coagulant_name"] if session["mode"] == "inteligente" else None,
            recommended_coagulant_dose=session["coagulant_dose_mgl"] if session["mode"] == "inteligente" else None,
            recommended_flocculant_name=session["flocculant_name"] if session["mode"] == "inteligente" else None,
            recommended_flocculant_dose=session["flocculant_dose_mgl"] if session["mode"] == "inteligente" else None,
            applied_coagulant_name=session["coagulant_name"],
            applied_coagulant_dose=session["coagulant_dose_mgl"],
            applied_flocculant_name=session["flocculant_name"],
            applied_flocculant_dose=session["flocculant_dose_mgl"],
            action_taken="Dosificacion historica",
            observations=session["operator_notes"] or "",
            active_alerts="[]",
            created_at=session["opened_at"]
        )
        cursor.execute("""
            UPDATE incidence_tickets
            SET status = ?, closed_at = ?, updated_at = COALESCE(?, created_at)
            WHERE ticket_number = ?
        """, (status_value, session["closed_at"], session["closed_at"], ticket_number))

    conn.commit()
    conn.close()

if __name__ == "__main__":
    print("Inicializando base de datos local Claritech...")
    init_db()
    print("Base de datos inicializada con éxito.")
