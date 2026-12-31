CREATE TYPE "FinanceDisbursementApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "Payment"
ADD COLUMN "approvalStatus" "FinanceDisbursementApprovalStatus",
ADD COLUMN "approvalReviewedById" TEXT,
ADD COLUMN "approvalReviewedAt" TIMESTAMP(3),
ADD COLUMN "approvalNote" TEXT;

CREATE INDEX "Payment_approvalStatus_idx" ON "Payment"("approvalStatus");