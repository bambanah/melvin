-- AlterTable
ALTER TABLE "User" ALTER COLUMN "bankNumber" SET DATA TYPE TEXT USING "bankNumber"::text;
