-- Add patientCode as nullable temporarily
ALTER TABLE "Patient"
ADD COLUMN "patientCode" TEXT;

-- Generate IDs for existing patient records
UPDATE "Patient"
SET "patientCode" = 'CLN-' || LPAD(
    "id"::TEXT,
    GREATEST(6, LENGTH("id"::TEXT)),
    '0'
);

-- Make patientCode required and unique
ALTER TABLE "Patient"
ALTER COLUMN "patientCode" SET NOT NULL;

CREATE UNIQUE INDEX "Patient_patientCode_key"
ON "Patient"("patientCode");

-- Automatically generate patientCode for future records
CREATE OR REPLACE FUNCTION generate_patient_code()
RETURNS TRIGGER AS $$
BEGIN
    NEW."patientCode" := 'CLN-' || LPAD(
        NEW."id"::TEXT,
        GREATEST(6, LENGTH(NEW."id"::TEXT)),
        '0'
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Patient_generate_patientCode"
BEFORE INSERT ON "Patient"
FOR EACH ROW
EXECUTE FUNCTION generate_patient_code();