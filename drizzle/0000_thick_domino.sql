CREATE TABLE "alert_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule_id" uuid,
	"fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"day" date NOT NULL,
	"severity" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"metric_key" text,
	"observed" numeric(14, 4),
	"delivered" text[] DEFAULT '{}' NOT NULL,
	"delivery_error" text,
	"acknowledged_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "alert_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"metric_key" text,
	"goal_id" uuid,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"severity" text DEFAULT 'info' NOT NULL,
	"channels" text[] DEFAULT '{"digest"}' NOT NULL,
	"cooldown_hours" integer DEFAULT 20 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_fired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid,
	"metric_key" text NOT NULL,
	"label" text,
	"comparator" text NOT NULL,
	"target" numeric(14, 4),
	"target_low" numeric(14, 4),
	"target_high" numeric(14, 4),
	"unit" text,
	"window" text DEFAULT 'day' NOT NULL,
	"aggregate" text DEFAULT 'sum' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"file_name" text NOT NULL,
	"file_hash" text NOT NULL,
	"rows_read" integer DEFAULT 0 NOT NULL,
	"rows_written" integer DEFAULT 0 NOT NULL,
	"rows_skipped" integer DEFAULT 0 NOT NULL,
	"warnings" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_panels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drawn_on" date NOT NULL,
	"lab" text,
	"panel_name" text,
	"notes" text,
	"source_file" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"panel_id" uuid NOT NULL,
	"analyte" text NOT NULL,
	"analyte_key" text NOT NULL,
	"value" numeric(14, 4),
	"value_text" text,
	"unit" text,
	"ref_low" numeric(14, 4),
	"ref_high" numeric(14, 4),
	"flag" text
);
--> statement-breakpoint
CREATE TABLE "metric_points" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"metric_key" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"day" date NOT NULL,
	"value" numeric(14, 4) NOT NULL,
	"unit" text NOT NULL,
	"source" text NOT NULL,
	"external_id" text,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"file_name" text,
	"file_path" text,
	"file_mime" text,
	"structured" jsonb,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "practice_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"day" date NOT NULL,
	"duration_min" numeric(8, 2) NOT NULL,
	"detail" jsonb,
	"source" text DEFAULT 'manual' NOT NULL,
	"external_id" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"external_user_id" text,
	"access_token_enc" text NOT NULL,
	"refresh_token_enc" text,
	"expires_at" timestamp with time zone,
	"scope" text,
	"last_synced_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strength_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workout_id" uuid NOT NULL,
	"exercise" text NOT NULL,
	"exercise_key" text NOT NULL,
	"set_index" integer NOT NULL,
	"reps" integer,
	"weight" numeric(10, 2),
	"weight_unit" text DEFAULT 'lb' NOT NULL,
	"rpe" numeric(4, 2),
	"is_warmup" boolean DEFAULT false NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"points_written" integer DEFAULT 0 NOT NULL,
	"message" text
);
--> statement-breakpoint
CREATE TABLE "workouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"external_id" text,
	"started_at" timestamp with time zone NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"name" text,
	"duration_sec" integer,
	"distance_m" numeric(12, 2),
	"elevation_gain_m" numeric(10, 2),
	"avg_hr" integer,
	"max_hr" integer,
	"calories" integer,
	"load" numeric(10, 2),
	"load_kind" text,
	"is_planned" boolean DEFAULT false NOT NULL,
	"plan_id" uuid,
	"notes" text,
	"raw" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert_events" ADD CONSTRAINT "alert_events_rule_id_alert_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."alert_rules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_panel_id_lab_panels_id_fk" FOREIGN KEY ("panel_id") REFERENCES "public"."lab_panels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strength_sets" ADD CONSTRAINT "strength_sets_workout_id_workouts_id_fk" FOREIGN KEY ("workout_id") REFERENCES "public"."workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workouts" ADD CONSTRAINT "workouts_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alert_events_day" ON "alert_events" USING btree ("day");--> statement-breakpoint
CREATE INDEX "alert_events_rule" ON "alert_events" USING btree ("rule_id");--> statement-breakpoint
CREATE INDEX "alert_rules_active" ON "alert_rules" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "goals_metric_active" ON "goals" USING btree ("metric_key","is_active");--> statement-breakpoint
CREATE INDEX "imports_hash" ON "imports" USING btree ("file_hash");--> statement-breakpoint
CREATE INDEX "lab_panels_drawn_on" ON "lab_panels" USING btree ("drawn_on");--> statement-breakpoint
CREATE INDEX "lab_results_panel" ON "lab_results" USING btree ("panel_id");--> statement-breakpoint
CREATE INDEX "lab_results_analyte" ON "lab_results" USING btree ("analyte_key");--> statement-breakpoint
CREATE UNIQUE INDEX "metric_points_dedupe" ON "metric_points" USING btree ("metric_key","source","occurred_at");--> statement-breakpoint
CREATE INDEX "metric_points_key_day" ON "metric_points" USING btree ("metric_key","day");--> statement-breakpoint
CREATE INDEX "metric_points_day" ON "metric_points" USING btree ("day");--> statement-breakpoint
CREATE INDEX "plans_kind_active" ON "plans" USING btree ("kind","is_active");--> statement-breakpoint
CREATE INDEX "practice_sessions_kind_day" ON "practice_sessions" USING btree ("kind","day");--> statement-breakpoint
CREATE UNIQUE INDEX "practice_sessions_dedupe" ON "practice_sessions" USING btree ("source","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "provider_accounts_provider_key" ON "provider_accounts" USING btree ("provider");--> statement-breakpoint
CREATE INDEX "strength_sets_workout" ON "strength_sets" USING btree ("workout_id");--> statement-breakpoint
CREATE INDEX "strength_sets_exercise" ON "strength_sets" USING btree ("exercise_key");--> statement-breakpoint
CREATE INDEX "sync_runs_provider_started" ON "sync_runs" USING btree ("provider","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workouts_source_external" ON "workouts" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "workouts_day" ON "workouts" USING btree ("day");--> statement-breakpoint
CREATE INDEX "workouts_kind_day" ON "workouts" USING btree ("kind","day");