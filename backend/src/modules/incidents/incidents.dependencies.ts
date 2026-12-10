import { IncidentRepository } from "./incidents.repository.js";
import { IncidentService } from "./incidents.service.js";

const incidentRepository = new IncidentRepository();
export const incidentService = new IncidentService(incidentRepository);
