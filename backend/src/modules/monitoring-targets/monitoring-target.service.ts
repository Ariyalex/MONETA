import {
  CreateMonitoringTargetInput,
  createMonitoringTargetSchema,
  ListMonitoringTargetQuery,
  ProbeType,
  UpdateMonitoringTargetInput,
  UpdateMonitoringTargetStatusInput,
} from "./monitoring-target.schema.js";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { AppError } from "../../shared/errors/app-error.js";
import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { monitoringTargetRepository } from "./monitoring-target.repository.js";
import { prometheusTargetSyncService } from "./monitoring-target.dependencies.js";

const MAX_ACTIVE_TARGETS = 15;

// address normalization

// menghapus bracket pada IPv6 yang diperoleh dari URL.hostname
function unwrapHostname(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "");
}

// normalisasi address agar format penyimpanannya konsisten
function normalizeAddress(address: string, probeType: ProbeType): string {
  switch (probeType) {
    case "ICMP": {
      if (isIP(address) !== 0) {
        return ipaddr.process(address).toString();
      }
      return address.toLowerCase().replace(/\.$/, "");
    }

    case "HTTP":
    case "HTTPS": {
      const url = new URL(address);
      return url.toString();
    }

    case "TCP": {
      const url = new URL(`tcp://${address}`);

      const hostname = unwrapHostname(url.hostname)
        .toLowerCase()
        .replace(/\.$/, "");

      const formattedHostname = hostname.includes(":")
        ? `[${hostname}]`
        : hostname;

      return `${formattedHostname}:${url.port}`;
    }
  }
}

function isPublicIp(address: string): boolean {
  if (!ipaddr.isValid(address)) {
    return false;
  }

  try {
    const parsedAddress = ipaddr.process(address);
    return parsedAddress.range() === "unicast";
  } catch {
    return false;
  }
}

// mengmbil hostname dari address berdasarkan jenis probe
function extractHostname(address: string, probeType: ProbeType): string {
  switch (probeType) {
    case "ICMP":
      return address;
    case "HTTP":
    case "HTTPS":
      return unwrapHostname(new URL(address).hostname);
    case "TCP":
      return unwrapHostname(new URL(`tcp://${address}`).hostname);
  }
}

// memastikan address berupa IP public atau hostname
// yang selurh hasil resolusi DNS-nya merupakan IP public
async function validatePublicTargetAddress(
  address: string,
  probeType: ProbeType,
): Promise<void> {
  const hostname = extractHostname(address, probeType);
  if (isIP(hostname) !== 0) {
    if (!isPublicIp(hostname)) {
      throw new AppError(
        400,
        "Only publicly routable IP addresses are allowed",
      );
    }
    return;
  }
  const normalizeHostname = hostname.toLowerCase().replace(/\.$/, "");

  let records: LookupAddress[];

  try {
    records = await lookup(normalizeHostname, {
      all: true,
      verbatim: true,
    });
  } catch {
    throw new AppError(400, "Target hostname cannot be resolved");
  }

  if (records.length === 0) {
    throw new AppError(400, "Target hostname has not DNS records");
  }

  const hasNonPublicAddress = records.some(
    (record) => !isPublicIp(record.address),
  );

  if (hasNonPublicAddress) {
    throw new AppError(
      400,
      "Target hostname resolves to a non-public IP address",
    );
  }
}

// prisma error handling
function getDatabaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }

  return undefined;
}

// menerjemahkan error database menjadi http application error.
function handleDatabaseError(error: unknown): never {
  const code = getDatabaseErrorCode(error);

  switch (code) {
    case "P2002":
      throw new AppError(
        409,
        "A monitoring target with the same address and probe type already exists",
      );
    case "P2025":
      throw new AppError(404, "Monitoring target not found");

    case "P2003":
      throw new AppError(
        409,
        "The operation violates a database relationship constraint",
      );
    default:
      throw error;
  }
}

// monitoring target service
export const monitoringTargetService = {
  async getAll(query: ListMonitoringTargetQuery) {
    const { items, total } = await monitoringTargetRepository.findMany(query);

    const totalPages = Math.ceil(total / query.limit);

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems: total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1 && total > 0,
      },
    };
  },

  async getById(id: string) {
    const target = await monitoringTargetRepository.findById(id);

    if (!target) {
      throw new AppError(404, "Monitoring target not found");
    }
    return target;
  },

  async create(input: CreateMonitoringTargetInput, createdBy: string) {
    const address = normalizeAddress(input.address, input.probeType);

    await validatePublicTargetAddress(address, input.probeType);

    const existingTarget =
      await monitoringTargetRepository.findByAddressAndProbeType(
        address,
        input.probeType,
      );

    if (existingTarget) {
      if (!existingTarget.isActive) {
        throw new AppError(
          409,
          "An inactive target with the same address and probe type already exist. Reactivate the target instead",
        );
      }

      throw new AppError(
        409,
        "A target with the same address and probe type already exists",
      );
    }

    const activeCount = await monitoringTargetRepository.countActive();

    if (activeCount >= MAX_ACTIVE_TARGETS) {
      throw new AppError(
        409,
        `Maximum active monitoring target reached (${MAX_ACTIVE_TARGETS})`,
      );
    }

    const data: CreateMonitoringTargetInput = {
      ...input,
      address,
    };

    try {
      const target = await monitoringTargetRepository.create({
        ...data,
        createdBy,
      });
      await prometheusTargetSyncService.sync();
      return target;
    } catch (error) {
      handleDatabaseError(error);
    }
  },

  async update(id: string, input: UpdateMonitoringTargetInput) {
    const current = await this.getById(id);

    const candidate: CreateMonitoringTargetInput = {
      name: input.name !== undefined ? input.name : current.name,
      address: input.address !== undefined ? input.address : current.address,
      description:
        input.description !== undefined
          ? input.description
          : (current.description ?? undefined),
      probeType:
        input.probeType !== undefined ? input.probeType : current.probeType,
      intervalSeconds:
        input.intervalSeconds !== undefined
          ? input.intervalSeconds
          : current.intervalSeconds,
      timeoutSeconds:
        input.timeoutSeconds !== undefined
          ? input.timeoutSeconds
          : current.timeoutSeconds,
    };

    const validation = createMonitoringTargetSchema.safeParse(candidate);

    if (!validation.success) {
      const messages = validation.error.issues
        .map((issue) => {
          const field = issue.path.join(".");
          return field ? `${field}: ${issue.message}` : issue.message;
        })
        .join("; ");

      throw new AppError(400, messages);
    }

    const normalizedAddress = normalizeAddress(
      candidate.address,
      candidate.probeType,
    );

    const networkConfigurationChanged =
      input.address !== undefined || input.probeType !== undefined;

    if (networkConfigurationChanged) {
      await validatePublicTargetAddress(normalizedAddress, candidate.probeType);

      const existingTarget =
        await monitoringTargetRepository.findByAddressAndProbeType(
          normalizedAddress,
          candidate.probeType,
          id,
        );

      if (existingTarget) {
        throw new AppError(
          409,
          "Another target with the same address and probe type already exists",
        );
      }
    }

    try {
      const target = await monitoringTargetRepository.update(id, {
        ...input,
        address: normalizedAddress,
      });
      await prometheusTargetSyncService.sync();
      return target;
    } catch (error) {
      handleDatabaseError(error);
    }
  },

  async updateStatus(id: string, input: UpdateMonitoringTargetStatusInput) {
    const current = await this.getById(id);

    if (current.isActive === input.isActive) {
      return current;
    }

    if (input.isActive) {
      await validatePublicTargetAddress(current.address, current.probeType);

      const activeCount = await monitoringTargetRepository.countActive();

      if (activeCount >= MAX_ACTIVE_TARGETS) {
        throw new AppError(
          409,
          `Maximum active monitoring target reached (${MAX_ACTIVE_TARGETS})`,
        );
      }
    }

    try {
      const target = await monitoringTargetRepository.updateStatus(
        id,
        input.isActive,
      );
      await prometheusTargetSyncService.sync();
      return target;
    } catch (error) {
      handleDatabaseError(error);
    }
  },

  async delete(id: string) {
    await this.getById(id);

    try {
      const target = await monitoringTargetRepository.delete(id);
      await prometheusTargetSyncService.sync();
      return target;
    } catch (error) {
      handleDatabaseError(error);
    }
  },
};
