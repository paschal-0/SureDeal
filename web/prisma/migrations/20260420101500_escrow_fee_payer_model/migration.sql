CREATE TYPE "EscrowFeePayer" AS ENUM ('BUYER', 'SELLER');

ALTER TABLE "escrows"
  ADD COLUMN "feePayer" "EscrowFeePayer" NOT NULL DEFAULT 'SELLER';
