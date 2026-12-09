ALTER TABLE "centres" DROP CONSTRAINT "centres_org_id_code_unique";--> statement-breakpoint
ALTER TABLE "reporting_periods" DROP CONSTRAINT "reporting_periods_org_id_kind_start_end_unique";--> statement-breakpoint
ALTER TABLE "action_items" ALTER COLUMN "conclusion_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "action_items" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "centres" ADD COLUMN "area" text DEFAULT 'Other' NOT NULL;--> statement-breakpoint
ALTER TABLE "centres" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "report_entries" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reporting_periods" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "centres_live_code" ON "centres" USING btree ("org_id","code") WHERE "centres"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "report_entries_manual_measure" ON "report_entries" USING btree ("org_id","period_id","centre_id","status","category",(case when "category" in ('Centre totals','H.ART','Training coverage','SPPB','MMSE','GT','LC') then '' else lower("title") end)) WHERE "report_entries"."kind" = 'manual' and "report_entries"."category" <> 'Leave' and "report_entries"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "reporting_periods_live_window" ON "reporting_periods" USING btree ("org_id","kind","start","end") WHERE "reporting_periods"."deleted_at" is null;--> statement-breakpoint
UPDATE centres
SET area = CASE WHEN code IN ('GLOWBB','SEENBB','GLOW_BB','SEEN_BB','GLOW_BUKIT_BATOK','SEEN_BUKIT_BATOK') THEN 'Bukit Batok' ELSE 'Nanyang' END
WHERE code IN ('GLOWBB','SEENBB','GLOW_BB','SEEN_BB','GLOW_BUKIT_BATOK','SEEN_BUKIT_BATOK','GLOWNY','SEENNY','GLOW_NY','SEEN_NY','GLOW_NANYANG','SEEN_NANYANG');--> statement-breakpoint
-- Nanyang IDs follow the ActivityHub centre registry. Keep any existing local centre and its ID.
INSERT INTO centres (org_id, code, name, area)
SELECT DISTINCT bb.org_id, ny.code, ny.name, 'Nanyang'
FROM centres bb
CROSS JOIN (VALUES ('GLOW_NY','GLOW Nanyang','GLOWNY','GLOW_NANYANG'), ('SEEN_NY','SEEN Nanyang','SEENNY','SEEN_NANYANG')) ny(code,name,compact,expanded)
WHERE bb.area = 'Bukit Batok'
  AND NOT EXISTS (SELECT 1 FROM centres c WHERE c.org_id=bb.org_id AND (c.code IN (ny.code,ny.compact,ny.expanded) OR lower(c.name)=lower(ny.name)));--> statement-breakpoint
UPDATE reporting_periods p
SET name='Week 1', kind=CASE WHEN p.kind='Fortnightly' AND NOT EXISTS (
  SELECT 1 FROM reporting_periods existing
  WHERE existing.org_id=p.org_id AND existing.kind='Custom' AND existing.start=p.start AND existing."end"=p."end"
) THEN 'Custom' ELSE p.kind END
WHERE lower(trim(p.name))='week 1' AND p.start=DATE '2026-11-27' AND p."end"=DATE '2026-12-25';--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='huddle_app') THEN
    GRANT UPDATE ON public.reporting_periods TO huddle_app;
  END IF;
END $$;
