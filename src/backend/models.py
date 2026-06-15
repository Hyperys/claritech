from pydantic import BaseModel, Field
from typing import Optional, List

class LoginRequest(BaseModel):
    username: str
    password: str

class UserCreate(BaseModel):
    name: str
    email: Optional[str] = None
    username: str
    password: str
    role: str = Field(..., description="Role must be: 'operativo', 'administrativo', 'gerente', or 'superusuario'")
    plant: Optional[str] = None

class UserUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    plant: Optional[str] = None
    status: Optional[str] = None
    password: Optional[str] = None

class UserResponse(BaseModel):
    id: int
    name: str
    email: Optional[str] = None
    username: str
    role: str
    plant: Optional[str] = None
    failed_attempts: int
    locked_until: Optional[str] = None
    status: str
    created_at: str
    last_access: Optional[str] = None

class SettingsUpdate(BaseModel):
    session_timeout_minutes: Optional[int] = None
    max_login_attempts: Optional[int] = None

class PredictInput(BaseModel):
    ph: float
    temp: float
    tds: float
    od: float

class JarraInput(BaseModel):
    ph_inicial: float
    temp_inicial: float
    tds_inicial: float
    od_inicial: float
    coagulante_usado: float
    floculante_usado: float
    ph_final: float
    temp_final: float
    tds_final: float
    od_final: float
    resultado_exitoso: bool

class TicketCreate(BaseModel):
    action_taken: str = "Reporte manual"
    observations: Optional[str] = None
    sampling_point: Optional[str] = "Punto General"
    production_line: Optional[str] = "Linea General"

class TicketObservationCreate(BaseModel):
    note: str

class TicketStatusUpdate(BaseModel):
    status: str = Field(..., description="Estado: abierto, cerrado, seguimiento")

class ObservationResponse(BaseModel):
    id: int
    ticket_id: int
    author_username: str
    author_name: str
    author_role: str
    note: str
    created_at: str

class TicketResponse(BaseModel):
    id: int
    ticket_number: Optional[str] = None
    session_id: Optional[int] = None
    created_at: str
    operator_username: str
    operator_name: str
    operator_role: Optional[str] = None
    sampling_point: str
    production_line: str
    pre_ph: Optional[float] = None
    pre_tds: Optional[float] = None
    pre_do: Optional[float] = None
    pre_temperature: Optional[float] = None
    recommended_coagulant_name: Optional[str] = None
    recommended_coagulant_dose_mgl: Optional[float] = None
    recommended_flocculant_name: Optional[str] = None
    recommended_flocculant_dose_mgl: Optional[float] = None
    applied_coagulant_name: Optional[str] = None
    applied_coagulant_dose_mgl: Optional[float] = None
    applied_flocculant_name: Optional[str] = None
    applied_flocculant_dose_mgl: Optional[float] = None
    action_taken: str
    observations: Optional[str] = None
    status: str
    active_alerts: str
    closed_at: Optional[str] = None
    updated_at: str
    observaciones: List[ObservationResponse] = []

class AuditLogResponse(BaseModel):
    id_log: str
    timestamp: str
    usuario: str
    rol: str
    accion: str
    detalle: Optional[str] = None
    ip: Optional[str] = None
    resultado: str

class ProductionLineCreate(BaseModel):
    name: str
    description: Optional[str] = None
    status: str = "activa"
    capacity_m3h: Optional[float] = None

class ProductionLineUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    capacity_m3h: Optional[float] = None

class SensorCreate(BaseModel):
    sensor_id: str
    sensor_type: str
    sampling_point: str
    production_line_id: Optional[int] = None
    installation_date: str
    useful_life_days: int = 365
    maintenance_threshold_days: int = 90

class SensorUpdate(BaseModel):
    sensor_type: Optional[str] = None
    sampling_point: Optional[str] = None
    production_line_id: Optional[int] = None
    installation_date: Optional[str] = None
    useful_life_days: Optional[int] = None
    maintenance_threshold_days: Optional[int] = None
    status: Optional[str] = None

class MaintenanceCreate(BaseModel):
    maintenance_date: str
    technician: str
    observations: Optional[str] = None

class TurbidityImpactEvaluate(BaseModel):
    ph: float
    temp: float
    tds: float
    od: float
    base_coagulant_mgl: Optional[float] = 35.0
    estimated_coagulant_mgl: Optional[float] = None
    monthly_volume_m3: Optional[float] = 25000.0
    chemical_cost_per_kg: Optional[float] = 48.0

class TurbidityImpactReview(BaseModel):
    observation: Optional[str] = None
