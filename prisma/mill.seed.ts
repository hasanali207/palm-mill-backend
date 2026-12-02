import { MillUnit, Prisma, PrismaClient, StageLine } from "@prisma/client";

const prisma = new PrismaClient();

/* Starting values only — the owner changes all of them in Settings.
   Nothing here is a target or a guaranteed figure. */

const STORAGE_AREAS = Array.from({ length: 8 }, (_, i) => ({
  code: `S${i + 1}`,
  name: `Storage ${i + 1}`,
}));

const MACHINES = [
  { code: "STERILIZER-1", name: "Sterilizer", capacityUnit: MillUnit.KG },
  { code: "DIGESTER-1", name: "Digester", capacityUnit: MillUnit.KG },
  { code: "PRESS-1", name: "Screw Press", capacityUnit: MillUnit.KG },
  { code: "CLARIFIER-1", name: "Clarifier", capacityUnit: MillUnit.LITRE },
  { code: "CRACKER-1", name: "Nut Cracker", capacityUnit: MillUnit.KG },
];

const GRADES = [
  { code: "A", nameEn: "Ripe", nameFr: "Mûr", sortOrder: 1 },
  { code: "B", nameEn: "Under-ripe", nameFr: "Pas assez mûr", sortOrder: 2 },
  { code: "C", nameEn: "Over-ripe / damaged", nameFr: "Trop mûr / abîmé", sortOrder: 3 },
];

// readings: min/max empty on purpose — set them with your equipment supplier
const reading = (key: string, labelEn: string, labelFr: string, unit: string) => ({
  key,
  labelEn,
  labelFr,
  unit,
  type: "number",
});

const STAGES: Prisma.ProcessStageCreateInput[] = [
  {
    code: "STERILIZATION",
    nameEn: "Sterilization",
    nameFr: "Stérilisation",
    sortOrder: 10,
    defaultUnit: MillUnit.KG,
    readingFields: [
      reading("cycleMin", "Cycle time", "Durée du cycle", "min"),
      reading("tempC", "Temperature", "Température", "°C"),
      reading("pressureBar", "Pressure", "Pression", "bar"),
    ],
  },
  {
    code: "THRESHING",
    nameEn: "Threshing",
    nameFr: "Égrappage",
    sortOrder: 20,
    defaultUnit: MillUnit.KG,
    isRequired: false,
  },
  {
    code: "DIGESTION",
    nameEn: "Digestion",
    nameFr: "Malaxage / Digestion",
    sortOrder: 30,
    defaultUnit: MillUnit.KG,
    readingFields: [reading("tempC", "Temperature", "Température", "°C")],
  },
  {
    code: "PRESSING",
    nameEn: "Pressing",
    nameFr: "Pressage",
    sortOrder: 40,
    defaultUnit: MillUnit.KG,
    readingFields: [reading("pressCakeKg", "Press cake", "Tourteau", "kg")],
  },
  {
    code: "CLARIFICATION_1",
    nameEn: "Clarification & purification 1",
    nameFr: "Clarification et purification 1",
    sortOrder: 50,
    defaultUnit: MillUnit.KG,
    readingFields: [
      reading("sludgeKg", "Water / sludge", "Eau / boues", "kg"),
      reading("tempC", "Temperature", "Température", "°C"),
    ],
  },
  {
    code: "CLARIFICATION_2",
    nameEn: "Clarification & purification 2",
    nameFr: "Clarification et purification 2",
    sortOrder: 60,
    defaultUnit: MillUnit.KG,
    readingFields: [reading("sludgeKg", "Water / sludge", "Eau / boues", "kg")],
  },
  {
    code: "PACKAGING",
    nameEn: "Storage / packaging",
    nameFr: "Stockage / conditionnement",
    sortOrder: 70,
    defaultUnit: MillUnit.LITRE,
    isRequired: false,
  },
  // kernel branch (parallel, from nuts / press cake)
  {
    code: "NUT_SEPARATION",
    nameEn: "Nut separation",
    nameFr: "Séparation des noix",
    line: StageLine.KERNEL,
    sortOrder: 110,
    defaultUnit: MillUnit.KG,
    isRequired: false,
  },
  {
    code: "CRACKING",
    nameEn: "Cracking",
    nameFr: "Concassage",
    line: StageLine.KERNEL,
    sortOrder: 120,
    defaultUnit: MillUnit.KG,
    isRequired: false,
  },
  {
    code: "KERNEL_SEPARATION",
    nameEn: "Kernel / shell separation",
    nameFr: "Séparation amandes / coques",
    line: StageLine.KERNEL,
    sortOrder: 130,
    defaultUnit: MillUnit.KG,
    isRequired: false,
  },
];

const SETTINGS: Record<string, Prisma.InputJsonValue> = {
  currency: "XAF",
  massBalanceTolerancePct: 5, // above this, closing a batch needs a reason + approval
  maxGrossKg: 80000, // weights above this are refused as impossible
  deductionNeedsApproval: true,
};

async function main() {
  for (const s of STORAGE_AREAS) {
    await prisma.storageArea.upsert({ where: { code: s.code }, update: {}, create: s });
  }
  for (const m of MACHINES) {
    await prisma.machine.upsert({ where: { code: m.code }, update: {}, create: m });
  }
  for (const g of GRADES) {
    await prisma.ffbGrade.upsert({ where: { code: g.code }, update: {}, create: g });
  }
  for (const st of STAGES) {
    await prisma.processStage.upsert({ where: { code: st.code }, update: {}, create: st });
  }
  for (const [key, value] of Object.entries(SETTINGS)) {
    await prisma.millSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  console.log("Mill seed done: storage areas, machines, grades, stages, settings");
  console.log("Prices are NOT seeded — add them in Settings → Prices (FCFA per kg).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
