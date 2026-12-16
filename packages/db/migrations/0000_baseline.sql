CREATE TYPE "public"."ActivityTransportType" AS ENUM('DISTANCE', 'PARKING', 'TOLL', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."HandoverType" AS ENUM('TRAVEL', 'IN_PLACE');--> statement-breakpoint
CREATE TYPE "public"."InvoiceStatus" AS ENUM('CREATED', 'SENT', 'PAID');--> statement-breakpoint
CREATE TYPE "public"."RateType" AS ENUM('KM', 'HOUR');--> statement-breakpoint
CREATE TABLE "Account" (
	"id" text PRIMARY KEY NOT NULL,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"userId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"idToken" text,
	"accessTokenExpiresAt" timestamp (3),
	"refreshTokenExpiresAt" timestamp (3),
	"scope" text,
	"password" text,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Activity" (
	"id" text PRIMARY KEY NOT NULL,
	"created" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"date" date NOT NULL,
	"startTime" time,
	"endTime" time,
	"transitDuration" numeric(65, 30),
	"transitDistance" numeric(65, 30),
	"itemDistance" integer,
	"groupSize" integer,
	"ownerId" text,
	"clientId" text,
	"supportItemId" text NOT NULL,
	"invoiceId" text,
	"tripId" text
);
--> statement-breakpoint
CREATE TABLE "ActivityTransportItem" (
	"id" text PRIMARY KEY NOT NULL,
	"activityId" text NOT NULL,
	"type" "ActivityTransportType" NOT NULL,
	"amount" numeric(65, 30) NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "Client" (
	"id" text PRIMARY KEY NOT NULL,
	"created" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"name" text NOT NULL,
	"number" text,
	"invoiceEmail" text,
	"active" boolean DEFAULT true NOT NULL,
	"defaultTransitDistance" numeric(65, 30),
	"defaultTransitTime" numeric(65, 30),
	"transitRatePerKm" numeric(65, 30),
	"billTo" text,
	"invoiceNumberPrefix" text,
	"ownerId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "InterClientLeg" (
	"id" text PRIMARY KEY NOT NULL,
	"tripId" text NOT NULL,
	"fromActivityId" text NOT NULL,
	"toActivityId" text NOT NULL,
	"distance" numeric(65, 30) NOT NULL,
	"duration" numeric(65, 30) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Invoice" (
	"id" text PRIMARY KEY NOT NULL,
	"created" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"sentAt" timestamp (3),
	"paidAt" timestamp (3),
	"invoiceNo" text NOT NULL,
	"billTo" text,
	"date" timestamp (3) NOT NULL,
	"status" "InvoiceStatus" DEFAULT 'CREATED' NOT NULL,
	"clientId" text NOT NULL,
	"ownerId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "InvoiceVersion" (
	"id" text PRIMARY KEY NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"invoiceId" text NOT NULL,
	"versionNumber" integer NOT NULL,
	"sentAt" timestamp (3) NOT NULL,
	"paidAt" timestamp (3),
	"total" numeric(65, 30) NOT NULL,
	"content" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "RegularTime" (
	"clientId" text PRIMARY KEY NOT NULL,
	"startTime" time(6) NOT NULL,
	"endTime" time(6) NOT NULL,
	"supportItemId" text NOT NULL,
	"claimsTravel" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Session" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"expiresAt" timestamp (3) NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"userId" text NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "SupportItem" (
	"id" text PRIMARY KEY NOT NULL,
	"created" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"description" text NOT NULL,
	"rateType" "RateType" DEFAULT 'HOUR' NOT NULL,
	"isGroup" boolean,
	"weekdayCode" text NOT NULL,
	"weeknightCode" text,
	"saturdayCode" text,
	"sundayCode" text,
	"weekdayRate" numeric(65, 30) NOT NULL,
	"weeknightRate" numeric(65, 30),
	"saturdayRate" numeric(65, 30),
	"sundayRate" numeric(65, 30),
	"ownerId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "SupportItemRates" (
	"id" text PRIMARY KEY NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"ownerId" text NOT NULL,
	"supportItemId" text NOT NULL,
	"clientId" text,
	"weekdayRate" numeric(65, 30),
	"weeknightRate" numeric(65, 30),
	"saturdayRate" numeric(65, 30),
	"sundayRate" numeric(65, 30)
);
--> statement-breakpoint
CREATE TABLE "Trip" (
	"id" text PRIMARY KEY NOT NULL,
	"created" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"date" date NOT NULL,
	"ownerId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "User" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"name" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"image" text,
	"abn" bigint,
	"bankName" text,
	"bankNumber" bigint,
	"bsb" integer,
	"transitRatePerKm" numeric(65, 30) DEFAULT '0.99' NOT NULL,
	"defaultSupportItemId" text,
	"defaultGroupSupportItemId" text
);
--> statement-breakpoint
CREATE TABLE "Verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp (3) NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "WorkSession" (
	"id" text PRIMARY KEY NOT NULL,
	"createdAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updatedAt" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"startAt" timestamp (3) NOT NULL,
	"endAt" timestamp (3),
	"timeZone" text NOT NULL,
	"ownerId" text NOT NULL,
	"precededByWorkSessionId" text,
	"handoverType" "HandoverType",
	"interClientDistance" numeric(65, 30),
	"interClientDuration" numeric(65, 30)
);
--> statement-breakpoint
CREATE TABLE "WorkSessionParticipant" (
	"workSessionId" text NOT NULL,
	"clientId" text NOT NULL,
	CONSTRAINT "WorkSessionParticipant_pkey" PRIMARY KEY("workSessionId","clientId")
);
--> statement-breakpoint
CREATE TABLE "WorkSessionTransportItem" (
	"id" text PRIMARY KEY NOT NULL,
	"workSessionId" text NOT NULL,
	"type" "ActivityTransportType" NOT NULL,
	"amount" numeric(65, 30) NOT NULL,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_supportItemId_fkey" FOREIGN KEY ("supportItemId") REFERENCES "public"."SupportItem"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "public"."Invoice"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "public"."Trip"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "ActivityTransportItem" ADD CONSTRAINT "ActivityTransportItem_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "public"."Activity"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Client" ADD CONSTRAINT "Client_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "InterClientLeg" ADD CONSTRAINT "InterClientLeg_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "public"."Trip"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "InvoiceVersion" ADD CONSTRAINT "InvoiceVersion_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "public"."Invoice"("id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "RegularTime" ADD CONSTRAINT "RegularTime_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "RegularTime" ADD CONSTRAINT "RegularTime_supportItemId_fkey" FOREIGN KEY ("supportItemId") REFERENCES "public"."SupportItem"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "SupportItem" ADD CONSTRAINT "SupportItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "SupportItemRates" ADD CONSTRAINT "SupportItemRates_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "SupportItemRates" ADD CONSTRAINT "SupportItemRates_supportItemId_fkey" FOREIGN KEY ("supportItemId") REFERENCES "public"."SupportItem"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "SupportItemRates" ADD CONSTRAINT "SupportItemRates_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_defaultSupportItemId_fkey" FOREIGN KEY ("defaultSupportItemId") REFERENCES "public"."SupportItem"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "User" ADD CONSTRAINT "User_defaultGroupSupportItemId_fkey" FOREIGN KEY ("defaultGroupSupportItemId") REFERENCES "public"."SupportItem"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "WorkSession" ADD CONSTRAINT "WorkSession_precededByWorkSessionId_fkey" FOREIGN KEY ("precededByWorkSessionId") REFERENCES "public"."WorkSession"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "WorkSessionParticipant" ADD CONSTRAINT "WorkSessionParticipant_workSessionId_fkey" FOREIGN KEY ("workSessionId") REFERENCES "public"."WorkSession"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "WorkSessionParticipant" ADD CONSTRAINT "WorkSessionParticipant_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."Client"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "WorkSessionTransportItem" ADD CONSTRAINT "WorkSessionTransportItem_workSessionId_fkey" FOREIGN KEY ("workSessionId") REFERENCES "public"."WorkSession"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "Account_providerId_accountId_key" ON "Account" USING btree ("providerId","accountId");--> statement-breakpoint
CREATE INDEX "Account_userId_idx" ON "Account" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "Activity_ownerId_idx" ON "Activity" USING btree ("ownerId");--> statement-breakpoint
CREATE INDEX "Activity_ownerId_date_startTime_idx" ON "Activity" USING btree ("ownerId","date","startTime");--> statement-breakpoint
CREATE INDEX "Activity_clientId_idx" ON "Activity" USING btree ("clientId");--> statement-breakpoint
CREATE INDEX "Activity_supportItemId_idx" ON "Activity" USING btree ("supportItemId");--> statement-breakpoint
CREATE INDEX "Activity_invoiceId_idx" ON "Activity" USING btree ("invoiceId");--> statement-breakpoint
CREATE INDEX "Activity_tripId_idx" ON "Activity" USING btree ("tripId");--> statement-breakpoint
CREATE INDEX "ActivityTransportItem_activityId_idx" ON "ActivityTransportItem" USING btree ("activityId");--> statement-breakpoint
CREATE INDEX "Client_ownerId_idx" ON "Client" USING btree ("ownerId");--> statement-breakpoint
CREATE INDEX "InterClientLeg_tripId_idx" ON "InterClientLeg" USING btree ("tripId");--> statement-breakpoint
CREATE INDEX "Invoice_clientId_idx" ON "Invoice" USING btree ("clientId");--> statement-breakpoint
CREATE INDEX "Invoice_ownerId_idx" ON "Invoice" USING btree ("ownerId");--> statement-breakpoint
CREATE UNIQUE INDEX "InvoiceVersion_invoiceId_versionNumber_key" ON "InvoiceVersion" USING btree ("invoiceId","versionNumber");--> statement-breakpoint
CREATE INDEX "InvoiceVersion_invoiceId_idx" ON "InvoiceVersion" USING btree ("invoiceId");--> statement-breakpoint
CREATE INDEX "RegularTime_supportItemId_idx" ON "RegularTime" USING btree ("supportItemId");--> statement-breakpoint
CREATE UNIQUE INDEX "Session_token_key" ON "Session" USING btree ("token");--> statement-breakpoint
CREATE INDEX "Session_userId_idx" ON "Session" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "SupportItem_ownerId_idx" ON "SupportItem" USING btree ("ownerId");--> statement-breakpoint
CREATE INDEX "SupportItemRates_supportItemId_idx" ON "SupportItemRates" USING btree ("supportItemId");--> statement-breakpoint
CREATE INDEX "SupportItemRates_ownerId_idx" ON "SupportItemRates" USING btree ("ownerId");--> statement-breakpoint
CREATE INDEX "SupportItemRates_clientId_idx" ON "SupportItemRates" USING btree ("clientId");--> statement-breakpoint
CREATE INDEX "Trip_ownerId_idx" ON "Trip" USING btree ("ownerId");--> statement-breakpoint
CREATE INDEX "Trip_ownerId_date_idx" ON "Trip" USING btree ("ownerId","date");--> statement-breakpoint
CREATE UNIQUE INDEX "User_email_key" ON "User" USING btree ("email");--> statement-breakpoint
CREATE INDEX "User_defaultSupportItemId_idx" ON "User" USING btree ("defaultSupportItemId");--> statement-breakpoint
CREATE INDEX "User_defaultGroupSupportItemId_idx" ON "User" USING btree ("defaultGroupSupportItemId");--> statement-breakpoint
CREATE INDEX "Verification_identifier_idx" ON "Verification" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "WorkSession_precededByWorkSessionId_key" ON "WorkSession" USING btree ("precededByWorkSessionId");--> statement-breakpoint
CREATE INDEX "WorkSession_ownerId_idx" ON "WorkSession" USING btree ("ownerId");--> statement-breakpoint
CREATE INDEX "WorkSession_ownerId_startAt_idx" ON "WorkSession" USING btree ("ownerId","startAt");--> statement-breakpoint
CREATE INDEX "WorkSessionParticipant_clientId_idx" ON "WorkSessionParticipant" USING btree ("clientId");--> statement-breakpoint
CREATE INDEX "WorkSessionTransportItem_workSessionId_idx" ON "WorkSessionTransportItem" USING btree ("workSessionId");