import { AppError } from "../../shared/errors/app-error.js";
import { DetectionResultRepository } from "./detection-result.repository.js";

export class DetectionResultService {
  constructor(
    private readonly detectionResultRepository: DetectionResultRepository,
  ) {}

  private mapTarget(result: {
    targetId: string | null;
    targetName: string | null;
    targetAddress: string | null;
    targetProbeType: "ICMP" | "HTTP" | "HTTPS" | "TCP" | null;
    target: {
      id: string;
      name: string;
      address: string;
      probeType: "ICMP" | "HTTP" | "HTTPS" | "TCP";
      isActive: boolean;
    } | null;
  }) {
    if (result.target) {
      return result.target;
    }

    if (result.targetName || result.targetAddress) {
      return {
        id: result.targetId,
        name: result.targetName,
        address: result.targetAddress,
        probeType: result.targetProbeType,
        isActive: null,
      };
    }
    return null;
  }

  async getAll(query: Parameters<DetectionResultRepository["findAll"]>[0]) {
    const { items, totalItems } =
      await this.detectionResultRepository.findAll(query);
    return {
      items: items.map((item) => ({
        ...item,
        target: this.mapTarget(item),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: Math.ceil(totalItems / query.limit),
      },
    };
  }

  async getById(id: string) {
    const detectionResult = await this.detectionResultRepository.findById(id);

    if (!detectionResult) {
      throw new AppError(404, "Detection result not found");
    }

    return {
      ...detectionResult,
      target: this.mapTarget(detectionResult),
    };
  }
}
