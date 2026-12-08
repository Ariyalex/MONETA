import { DetectionResultRepository } from "./detection-result.repository.js";
import { DetectionResultService } from "./detection-result.service.js";

const detectionResultRepository = new DetectionResultRepository();
export const detectionResultService = new DetectionResultService(
  detectionResultRepository,
);
