/** CLARITECH — DB public API re-export (v2.0) */
export {
  // Operators
  getOperators,
  createOperator,
  // Chemicals
  getChemicalsByType,
  getAllChemicals,
  // Sessions
  openSession,
  closeSession,
  getSessions,
  getSessionById,
  getHistorySessions,
  // Dosing
  addDosingEvent,
  startTreatmentSessionTransaction,
  // ML / Export
  getMLTrainingData,
  exportMLDataAsCSV,
  getStats,
  // ML Pipeline integration
  getPipelinePrediction,
  registerJarraFeedback,
  // Audit Logs (Phase 2)
  getAuditLogs,
  countAuditLogs,
  // Tickets / Incidencias (Phase 2)
  getTickets,
  getTicketById,
  createTicket,
  addTicketObservation,
  updateTicketStatus,
  deleteTicket,
  // Phase 3
  getProductionLines,
  createProductionLine,
  updateProductionLine,
  deleteProductionLine,
  getSensors,
  createSensor,
  updateSensor,
  registerSensorMaintenance,
  getActiveTurbidityImpact,
  evaluateTurbidityImpact,
  reviewTurbidityImpact,
  // Phase 5 — Croquis
  getCroquis,
  saveCroquis,
  getPuntosMuestreo,
  getPuntoMuestreo,
} from './queries';
