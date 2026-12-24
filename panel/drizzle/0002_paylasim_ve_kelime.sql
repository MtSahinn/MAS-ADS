CREATE TABLE "keyword_metrics" (
	"ad_account_id" uuid NOT NULL,
	"date" date NOT NULL,
	"keyword" text NOT NULL,
	"impressions" bigint NOT NULL,
	"clicks" bigint NOT NULL,
	"cost_micros" bigint NOT NULL,
	"conversions" double precision NOT NULL,
	CONSTRAINT "keyword_metrics_ad_account_id_date_keyword_pk" PRIMARY KEY("ad_account_id","date","keyword")
);
--> statement-breakpoint
CREATE TABLE "social_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"network" text NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"source" text NOT NULL,
	"credential_id" uuid,
	"last_sync_at" timestamp with time zone,
	"last_sync_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "social_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"social_account_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"kind" text NOT NULL,
	"caption" text,
	"permalink" text,
	"published_at" timestamp with time zone NOT NULL,
	"thumbnail" "bytea",
	"views" bigint,
	"reach" bigint,
	"likes" bigint,
	"comments" bigint,
	"shares" bigint,
	"saves" bigint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "keyword_metrics" ADD CONSTRAINT "keyword_metrics_ad_account_id_ad_accounts_id_fk" FOREIGN KEY ("ad_account_id") REFERENCES "public"."ad_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_credential_id_platform_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."platform_credentials"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_social_account_id_social_accounts_id_fk" FOREIGN KEY ("social_account_id") REFERENCES "public"."social_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "social_accounts_network_ext" ON "social_accounts" USING btree ("network","external_id");--> statement-breakpoint
CREATE INDEX "social_accounts_customer_idx" ON "social_accounts" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "social_posts_account_ext" ON "social_posts" USING btree ("social_account_id","external_id");--> statement-breakpoint
CREATE INDEX "social_posts_published" ON "social_posts" USING btree ("social_account_id","published_at");