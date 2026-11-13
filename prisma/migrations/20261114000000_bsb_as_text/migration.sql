-- AlterTable
ALTER TABLE "User" ALTER COLUMN "bsb" SET DATA TYPE TEXT USING lpad("bsb"::text, 6, '0');
