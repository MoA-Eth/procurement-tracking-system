CREATE TYPE "SupplierAccountClosureStatus" AS ENUM ('REQUESTED', 'CLOSED', 'REJECTED');

CREATE TABLE "SupplierAccountClosure" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "SupplierAccountClosureStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedById" TEXT NOT NULL,
    "closedById" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierAccountClosure_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SupplierAccountClosure_supplierId_createdAt_idx" ON "SupplierAccountClosure"("supplierId", "createdAt");
CREATE INDEX "SupplierAccountClosure_status_idx" ON "SupplierAccountClosure"("status");

ALTER TABLE "SupplierAccountClosure"
ADD CONSTRAINT "SupplierAccountClosure_supplierId_fkey"
FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;