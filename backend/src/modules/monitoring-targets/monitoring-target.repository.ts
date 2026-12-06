import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import {
  CreateMonitoringTargetInput,
  ListMonitoringTargetQuery,
  ProbeType,
  UpdateMonitoringTargetInput,
} from "./monitoring-target.schema.js";

// repository type

// data yang diperlukan untuk membuat target baru.
type CreateTargetData = CreateMonitoringTargetInput & {
  createdBy: string;
};

type TargetFilters = Pick<
  ListMonitoringTargetQuery,
  "search" | "probeType" | "isActive"
>;

// Query builder
function buildWhere(filters: TargetFilters): Prisma.MonitoringTargetWhereInput {
  const where: Prisma.MonitoringTargetWhereInput = {};

  if (filters.probeType !== undefined) {
    where.probeType = filters.probeType;
  }

  if (filters.isActive !== undefined) {
    where.isActive = filters.isActive;
  }

  if (filters.search) {
    where.OR = [
      {
        name: {
          contains: filters.search,
          mode: "insensitive",
        },
      },
      {
        address: {
          contains: filters.search,
          mode: "insensitive",
        },
      },
    ];
  }
  return where;
}

// repository
export const monitoringTargetRepository = {
  // find many
  async findMany(query: ListMonitoringTargetQuery) {
    const where = buildWhere(query);

    // menghitung posisi awal data
    const skip = (query.page - 1) * query.limit;

    // mengambil data dan total jumlah data secara bersamaan
    const [items, total] = await prisma.$transaction([
      //   mengabil item berdasarkan where query dan page
      prisma.monitoringTarget.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: {
          createdAt: "desc",
        },

        // mengambil informasi pembuat tanpa password
        include: {
          creator: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      }),

      //   mengambil jumlah data
      prisma.monitoringTarget.count({
        where,
      }),
    ]);

    return {
      items,
      total,
    };
  },

  findById(id: string) {
    return prisma.monitoringTarget.findUnique({
      where: {
        id: id,
      },
      include: {
        creator: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });
  },

  //   find by address and probe type
  // memeriksa apakah kombinasi address dan probe sudah terdaftar
  findByAddressAndProbeType(
    address: string,
    probeType: ProbeType,
    excludeId?: string,
  ) {
    return prisma.monitoringTarget.findFirst({
      where: {
        address,
        probeType,
        ...(excludeId
          ? {
              id: {
                not: excludeId,
              },
            }
          : {}),
      },
    });
  },

  async findAllActiveForSync() {
    return prisma.monitoringTarget.findMany({
      where: {
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        address: true,
        probeType: true,
        intervalSeconds: true,
        timeoutSeconds: true,
      },
      orderBy: {
        createdAt: "asc",
      },
    });
  },

  async findForMonitoring(id: string) {
    return prisma.monitoringTarget.findUnique({
      where: {
        id,
      },
      select: {
        id: true,
        name: true,
        address: true,
        probeType: true,
        intervalSeconds: true,
        timeoutSeconds: true,
        isActive: true,
      },
    });
  },

  //   menghitung jumlah target yang sedang aktif
  countActive() {
    return prisma.monitoringTarget.count({
      where: {
        isActive: true,
      },
    });
  },

  //   membuat target baru
  create(data: CreateTargetData) {
    return prisma.monitoringTarget.create({
      data: {
        name: data.name,
        address: data.address,
        description: data.description ?? null,
        probeType: data.probeType,
        intervalSeconds: data.intervalSeconds,
        timeoutSeconds: data.timeoutSeconds,
        isActive: true,
        createdBy: data.createdBy,
      },
      include: {
        creator: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });
  },

  update(id: string, input: UpdateMonitoringTargetInput) {
    // menyiapkan data yang akan diperbarui
    const data: Prisma.MonitoringTargetUpdateInput = {};

    if (input.name !== undefined) {
      data.name = input.name;
    }
    if (input.address !== undefined) {
      data.address = input.address;
    }
    if (input.description !== undefined) {
      data.description = input.description;
    }
    if (input.probeType !== undefined) {
      data.probeType = input.probeType;
    }
    if (input.intervalSeconds !== undefined) {
      data.intervalSeconds = input.intervalSeconds;
    }
    if (input.timeoutSeconds !== undefined) {
      data.timeoutSeconds = input.timeoutSeconds;
    }

    return prisma.monitoringTarget.update({
      where: {
        id,
      },
      data,
      include: {
        creator: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });
  },

  //   aktifkan atau nonaktifkan monitoring target
  updateStatus(id: string, isActive: boolean) {
    return prisma.monitoringTarget.update({
      where: {
        id,
      },
      data: {
        isActive,
      },
      include: {
        creator: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });
  },

  delete(id: string) {
    return prisma.monitoringTarget.delete({
      where: {
        id,
      },
    });
  },
};
