-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'ADMIN', 'PRODUCTION_SUPERVISOR', 'RECEPTION_CLERK', 'MACHINE_OPERATOR', 'QUALITY_OFFICER', 'CASHIER', 'ACCOUNTANT', 'VIEWER');

-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('EN', 'FR');

-- CreateEnum
CREATE TYPE "IntakeStatus" AS ENUM ('STORED', 'PARTLY_USED', 'USED');

-- CreateEnum
CREATE TYPE "IntakeDecision" AS ENUM ('ACCEPTED', 'PARTLY_REJECTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MillBatchStatus" AS ENUM ('IN_PROGRESS', 'AWAITING_APPROVAL', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StageLine" AS ENUM ('MAIN', 'KERNEL');

-- CreateEnum
CREATE TYPE "OutputType" AS ENUM ('CPO', 'KERNEL', 'SHELL', 'FIBER', 'EFB', 'SLUDGE', 'WATER', 'WASTE', 'WIP', 'OTHER');

-- CreateEnum
CREATE TYPE "MillUnit" AS ENUM ('KG', 'LITRE', 'BAG', 'UNIT');

-- CreateEnum
CREATE TYPE "MachineEventType" AS ENUM ('RUNNING', 'DOWN');

-- CreateEnum
CREATE TYPE "PayMethod" AS ENUM ('CASH', 'MOBILE_MONEY', 'BANK');

-- CreateEnum
CREATE TYPE "SupplierPaymentType" AS ENUM ('PAYMENT', 'ADVANCE', 'DEDUCTION');

-- CreateEnum
CREATE TYPE "SupplierPaymentStatus" AS ENUM ('PENDING', 'APPROVED', 'VOID');

-- CreateEnum
CREATE TYPE "MillPhotoEntity" AS ENUM ('FARMER', 'INTAKE', 'STORAGE', 'BATCH', 'KERNEL', 'MACHINE', 'DAILY');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "phone" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'VIEWER',
    "preferredLocale" "Locale" NOT NULL DEFAULT 'FR',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "deviceInfo" TEXT,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "oldData" JSONB,
    "newData" JSONB,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Farmer" (
    "id" TEXT NOT NULL,
    "farmerNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "whatsapp" TEXT,
    "village" TEXT,
    "language" "Locale" NOT NULL DEFAULT 'FR',
    "paymentMethod" "PayMethod" NOT NULL DEFAULT 'CASH',
    "mobileMoneyProvider" TEXT,
    "mobileMoneyNumber" TEXT,
    "bankAccount" TEXT,
    "priceAgreement" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Farmer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorageArea" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacityKg" DECIMAL(14,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorageArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FfbGrade" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameFr" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FfbGrade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceRule" (
    "id" TEXT NOT NULL,
    "gradeId" TEXT,
    "pricePerKg" DECIMAL(14,2) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "note" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PalmIntake" (
    "id" TEXT NOT NULL,
    "intakeNumber" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "storageAreaId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vehicleNumber" TEXT,
    "driverName" TEXT,
    "grossKg" DECIMAL(14,2) NOT NULL,
    "tareKg" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "netKg" DECIMAL(14,2) NOT NULL,
    "rejectedKg" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "rejectReason" TEXT,
    "acceptedKg" DECIMAL(14,2) NOT NULL,
    "remainingKg" DECIMAL(14,2) NOT NULL,
    "manualWeight" BOOLEAN NOT NULL DEFAULT true,
    "decision" "IntakeDecision" NOT NULL DEFAULT 'ACCEPTED',
    "gradeId" TEXT,
    "priceRuleId" TEXT,
    "unitPrice" DECIMAL(14,2),
    "amountDue" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "bags" INTEGER,
    "notes" TEXT,
    "status" "IntakeStatus" NOT NULL DEFAULT 'STORED',
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PalmIntake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierPayment" (
    "id" TEXT NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "type" "SupplierPaymentType" NOT NULL,
    "method" "PayMethod" NOT NULL DEFAULT 'CASH',
    "amount" DECIMAL(14,2) NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "SupplierPaymentStatus" NOT NULL DEFAULT 'APPROVED',
    "intakeId" TEXT,
    "recordedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessStage" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameFr" TEXT NOT NULL,
    "line" "StageLine" NOT NULL DEFAULT 'MAIN',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "defaultUnit" "MillUnit" NOT NULL DEFAULT 'KG',
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "readingFields" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProcessStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MillBatch" (
    "id" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shift" TEXT,
    "completedAt" TIMESTAMP(3),
    "currentStageId" TEXT,
    "status" "MillBatchStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "inputKg" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cpoKg" DECIMAL(14,2),
    "oilLitres" DECIMAL(14,2),
    "packagedUnits" INTEGER,
    "packageSizeL" DECIMAL(10,2),
    "oerPercent" DECIMAL(7,3),
    "outputKg" DECIMAL(14,2),
    "varianceKg" DECIMAL(14,2),
    "variancePct" DECIMAL(7,3),
    "varianceReason" TEXT,
    "missingStagesReason" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "notes" TEXT,
    "managerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MillBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MillBatchIntake" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "intakeId" TEXT NOT NULL,
    "quantityKg" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "MillBatchIntake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BatchOutput" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "type" "OutputType" NOT NULL,
    "quantityKg" DECIMAL(14,2) NOT NULL,
    "note" TEXT,

    CONSTRAINT "BatchOutput_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MillStageLog" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "machineId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "quantityIn" DECIMAL(14,2),
    "quantityOut" DECIMAL(14,2),
    "unit" "MillUnit" NOT NULL DEFAULT 'KG',
    "readings" JSONB,
    "outOfRange" JSONB,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MillStageLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KernelRecord" (
    "id" TEXT NOT NULL,
    "recordDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "batchId" TEXT,
    "nutInputKg" DECIMAL(14,2),
    "kernelKg" DECIMAL(14,2) NOT NULL,
    "shellKg" DECIMAL(14,2),
    "crackedKg" DECIMAL(14,2),
    "kernelOilL" DECIMAL(14,2),
    "bagsPacked" INTEGER,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KernelRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Machine" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacityPerHr" DECIMAL(14,2),
    "capacityUnit" "MillUnit" NOT NULL DEFAULT 'KG',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MachineEvent" (
    "id" TEXT NOT NULL,
    "machineId" TEXT NOT NULL,
    "type" "MachineEventType" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "outputQty" DECIMAL(14,2),
    "outputUnit" "MillUnit",
    "reason" TEXT,
    "batchId" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MachineEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MillPhoto" (
    "id" TEXT NOT NULL,
    "entityType" "MillPhotoEntity" NOT NULL,
    "entityId" TEXT,
    "stageId" TEXT,
    "caption" TEXT,
    "url" TEXT NOT NULL,
    "storageKey" TEXT,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MillPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MillDailyNote" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "summary" TEXT,
    "problems" TEXT,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MillDailyNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MillSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MillSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "MillSequence" (
    "id" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MillSequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_isRevoked_expiresAt_idx" ON "RefreshToken"("userId", "isRevoked", "expiresAt");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_createdAt_idx" ON "AuditLog"("entity", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Farmer_farmerNumber_key" ON "Farmer"("farmerNumber");

-- CreateIndex
CREATE INDEX "Farmer_name_idx" ON "Farmer"("name");

-- CreateIndex
CREATE INDEX "Farmer_phone_idx" ON "Farmer"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "StorageArea_code_key" ON "StorageArea"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FfbGrade_code_key" ON "FfbGrade"("code");

-- CreateIndex
CREATE INDEX "PriceRule_gradeId_effectiveFrom_idx" ON "PriceRule"("gradeId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "PalmIntake_intakeNumber_key" ON "PalmIntake"("intakeNumber");

-- CreateIndex
CREATE INDEX "PalmIntake_farmerId_receivedAt_idx" ON "PalmIntake"("farmerId", "receivedAt");

-- CreateIndex
CREATE INDEX "PalmIntake_storageAreaId_status_idx" ON "PalmIntake"("storageAreaId", "status");

-- CreateIndex
CREATE INDEX "PalmIntake_receivedAt_idx" ON "PalmIntake"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierPayment_paymentNumber_key" ON "SupplierPayment"("paymentNumber");

-- CreateIndex
CREATE INDEX "SupplierPayment_farmerId_paidAt_idx" ON "SupplierPayment"("farmerId", "paidAt");

-- CreateIndex
CREATE INDEX "SupplierPayment_status_idx" ON "SupplierPayment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessStage_code_key" ON "ProcessStage"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MillBatch_batchNumber_key" ON "MillBatch"("batchNumber");

-- CreateIndex
CREATE INDEX "MillBatch_status_startedAt_idx" ON "MillBatch"("status", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MillBatchIntake_batchId_intakeId_key" ON "MillBatchIntake"("batchId", "intakeId");

-- CreateIndex
CREATE INDEX "BatchOutput_batchId_idx" ON "BatchOutput"("batchId");

-- CreateIndex
CREATE INDEX "MillStageLog_batchId_stageId_idx" ON "MillStageLog"("batchId", "stageId");

-- CreateIndex
CREATE INDEX "MillStageLog_startedAt_idx" ON "MillStageLog"("startedAt");

-- CreateIndex
CREATE INDEX "KernelRecord_recordDate_idx" ON "KernelRecord"("recordDate");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_code_key" ON "Machine"("code");

-- CreateIndex
CREATE INDEX "MachineEvent_machineId_startedAt_idx" ON "MachineEvent"("machineId", "startedAt");

-- CreateIndex
CREATE INDEX "MachineEvent_startedAt_idx" ON "MachineEvent"("startedAt");

-- CreateIndex
CREATE INDEX "MillPhoto_entityType_entityId_idx" ON "MillPhoto"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "MillPhoto_takenAt_idx" ON "MillPhoto"("takenAt");

-- CreateIndex
CREATE UNIQUE INDEX "MillDailyNote_day_key" ON "MillDailyNote"("day");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Farmer" ADD CONSTRAINT "Farmer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRule" ADD CONSTRAINT "PriceRule_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FfbGrade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceRule" ADD CONSTRAINT "PriceRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PalmIntake" ADD CONSTRAINT "PalmIntake_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PalmIntake" ADD CONSTRAINT "PalmIntake_storageAreaId_fkey" FOREIGN KEY ("storageAreaId") REFERENCES "StorageArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PalmIntake" ADD CONSTRAINT "PalmIntake_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "FfbGrade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PalmIntake" ADD CONSTRAINT "PalmIntake_priceRuleId_fkey" FOREIGN KEY ("priceRuleId") REFERENCES "PriceRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PalmIntake" ADD CONSTRAINT "PalmIntake_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "PalmIntake"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillBatch" ADD CONSTRAINT "MillBatch_currentStageId_fkey" FOREIGN KEY ("currentStageId") REFERENCES "ProcessStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillBatch" ADD CONSTRAINT "MillBatch_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillBatch" ADD CONSTRAINT "MillBatch_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillBatchIntake" ADD CONSTRAINT "MillBatchIntake_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MillBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillBatchIntake" ADD CONSTRAINT "MillBatchIntake_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "PalmIntake"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BatchOutput" ADD CONSTRAINT "BatchOutput_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MillBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillStageLog" ADD CONSTRAINT "MillStageLog_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MillBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillStageLog" ADD CONSTRAINT "MillStageLog_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "ProcessStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillStageLog" ADD CONSTRAINT "MillStageLog_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillStageLog" ADD CONSTRAINT "MillStageLog_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KernelRecord" ADD CONSTRAINT "KernelRecord_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MillBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KernelRecord" ADD CONSTRAINT "KernelRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineEvent" ADD CONSTRAINT "MachineEvent_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineEvent" ADD CONSTRAINT "MachineEvent_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MillBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MachineEvent" ADD CONSTRAINT "MachineEvent_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillPhoto" ADD CONSTRAINT "MillPhoto_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MillDailyNote" ADD CONSTRAINT "MillDailyNote_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
