-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "role" TEXT DEFAULT 'user',
    "banned" BOOLEAN DEFAULT false,
    "banReason" TEXT,
    "banExpires" TIMESTAMPTZ(3),
    "phone" TEXT DEFAULT '',
    "department" TEXT DEFAULT '',
    "batch" TEXT DEFAULT '',
    "studentId" TEXT DEFAULT '',
    "avatarId" TEXT,
    "signupAs" TEXT,
    "buyerProfile" BOOLEAN,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    "impersonatedBy" TEXT,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMPTZ(3),
    "refreshTokenExpiresAt" TIMESTAMPTZ(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rateLimit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "rateLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_attempts" (
    "id" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "first_failure_at" TIMESTAMPTZ(3),
    "locked_until" TIMESTAMPTZ(3),
    "resets" INTEGER NOT NULL DEFAULT 0,
    "first_reset_at" TIMESTAMPTZ(3),

    CONSTRAINT "auth_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "universities" (
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short_name" TEXT NOT NULL,

    CONSTRAINT "universities_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "staff_roles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "active_key" TEXT,
    "assigned_by" TEXT NOT NULL,
    "assigned_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "ended_by" TEXT,
    "end_note" TEXT,
    "profile" JSONB,
    "profile_completed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_roles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "session_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sellers" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "batch" TEXT NOT NULL,
    "avatar_path" TEXT,
    "status" TEXT NOT NULL,
    "order_email_enabled" BOOLEAN NOT NULL DEFAULT true,
    "notification_email" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_identities" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "student_id_image" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seller_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stores" (
    "id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "category_other" TEXT,
    "contact_number" TEXT NOT NULL,
    "logo_path" TEXT,
    "status" TEXT NOT NULL,
    "rejection_reason" TEXT,
    "approved_at" TIMESTAMPTZ(3),
    "featured_university_slug" TEXT,
    "fee_suspension" JSONB,
    "whatsapp" TEXT,
    "payment_methods" JSONB,
    "auto_reply" JSONB,
    "contact_links" JSONB,
    "delivery" JSONB,
    "delivery_time" JSONB,
    "setup_prompt_seen_at" TIMESTAMPTZ(3),
    "platform_fee_acknowledged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_follows" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "store_follows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "category_other" TEXT,
    "subcategory" TEXT,
    "item_type" TEXT,
    "price" DECIMAL(12,2) NOT NULL,
    "original_price" DECIMAL(12,2),
    "condition" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "images" TEXT[],
    "in_stock" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "featured_university_slug" TEXT,
    "product_type" TEXT,
    "variant_options" JSONB,
    "size_chart" JSONB,
    "variant_pricing" TEXT,
    "online_payment" BOOLEAN,
    "moderation" TEXT,
    "moderation_reason" TEXT,
    "moderated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "options" JSONB NOT NULL,
    "price" DECIMAL(12,2),
    "stock" INTEGER NOT NULL,
    "sku" TEXT,
    "volume" JSONB,
    "weight" JSONB,

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("product_id","id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "seller_user_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_phone" TEXT NOT NULL,
    "delivery_address" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "shipping_fee" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "fulfillment" JSONB,
    "delivery_promise" JSONB,
    "same_day" JSONB,
    "status" TEXT NOT NULL,
    "delivered_at" TIMESTAMPTZ(3),
    "refunded_amount" DECIMAL(12,2),
    "refunds" JSONB,
    "payment" JSONB,
    "payment_trx_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "product_id" TEXT,
    "product_name" TEXT NOT NULL,
    "product_image" TEXT,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total" DECIMAL(12,2) NOT NULL,
    "variant_id" TEXT,
    "variant_label" TEXT,
    "variant_options" JSONB,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("order_id","id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "rating" SMALLINT NOT NULL,
    "comment" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_outbox" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "to_email" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "locked_at" TIMESTAMPTZ(3),
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "order_id" TEXT,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "seller_user_id" TEXT NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "product_price" DECIMAL(12,2) NOT NULL,
    "product_image" TEXT,
    "buyer_name" TEXT NOT NULL,
    "first_message_at" TIMESTAMPTZ(3),
    "last_message_at" TIMESTAMPTZ(3),
    "last_message_preview" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "kind" TEXT,
    "context_id" TEXT,
    "context_subtitle" TEXT,
    "auto_replied_at" TIMESTAMPTZ(3),

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "sender_role" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "auto_reply" BOOLEAN,
    "auto_reply_key" TEXT,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_presence" (
    "id" TEXT NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "online_until" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_presence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preowned_listings" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "category_other" TEXT,
    "subcategory" TEXT,
    "item_type" TEXT,
    "price" DECIMAL(12,2) NOT NULL,
    "price_type" TEXT,
    "sold_price" DECIMAL(12,2),
    "original_price" DECIMAL(12,2),
    "condition" TEXT NOT NULL,
    "images" TEXT[],
    "location" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "moderation" TEXT NOT NULL,
    "sold_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "preowned_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blood_requests" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "patient_name" TEXT,
    "blood_group" TEXT NOT NULL,
    "hospital_name" TEXT NOT NULL,
    "hospital_location" TEXT NOT NULL,
    "needed_on" TIMESTAMPTZ(3) NOT NULL,
    "donors_needed" INTEGER NOT NULL,
    "contact_preference" TEXT NOT NULL,
    "contact_phone" TEXT,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "moderation" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blood_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "donor_profiles" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "blood_group" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "batch" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "contact_preference" TEXT NOT NULL,
    "contact_phone" TEXT,
    "availability" TEXT NOT NULL,
    "moderation" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "donor_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bashalagbe_listings" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "rent" DECIMAL(12,2) NOT NULL,
    "advance" DECIMAL(12,2),
    "available_from" TIMESTAMPTZ(3) NOT NULL,
    "area" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "address_public" BOOLEAN NOT NULL,
    "map_url" TEXT,
    "images" TEXT[],
    "description" TEXT NOT NULL,
    "facilities" JSONB NOT NULL,
    "roommate" JSONB,
    "status" TEXT NOT NULL,
    "moderation" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bashalagbe_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "reporter_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "complaints" (
    "id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "target_label" TEXT NOT NULL,
    "store_id" TEXT,
    "reporter_id" TEXT NOT NULL,
    "reporter_role" TEXT,
    "subject_user_id" TEXT,
    "category" TEXT NOT NULL,
    "description" VARCHAR(1000) NOT NULL,
    "status" TEXT NOT NULL,
    "open_key" TEXT,
    "resolution_note" TEXT,
    "history" JSONB NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketplace_events" (
    "id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "banner_url" TEXT NOT NULL,
    "product_ids" TEXT[],
    "is_active" BOOLEAN NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketplace_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_invoices" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "seller_user_id" TEXT NOT NULL,
    "billing_month" TEXT NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "eligible_sales" DECIMAL(12,2) NOT NULL,
    "order_count" INTEGER NOT NULL,
    "commission_percent" DECIMAL(5,2) NOT NULL,
    "fee" DECIMAL(12,2) NOT NULL,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL,
    "overdue" BOOLEAN NOT NULL,
    "paid_amount" DECIMAL(12,2),
    "paid_at" TIMESTAMPTZ(3),
    "payment_submission_id" TEXT,
    "verified_by" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "platform_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_submissions" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "seller_user_id" TEXT NOT NULL,
    "store_name" TEXT NOT NULL,
    "seller_name" TEXT NOT NULL,
    "seller_email" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "invoice_id" TEXT,
    "promotion_id" TEXT,
    "billing_month" TEXT,
    "package_id" TEXT,
    "product_ids" TEXT[],
    "method" TEXT NOT NULL,
    "sender_phone" TEXT NOT NULL,
    "receiver_number" TEXT NOT NULL,
    "trx_id" TEXT NOT NULL,
    "expected_amount" DECIMAL(12,2) NOT NULL,
    "submitted_amount" DECIMAL(12,2) NOT NULL,
    "status" TEXT NOT NULL,
    "open_key" TEXT,
    "trx_key" TEXT,
    "verified_amount" DECIMAL(12,2),
    "verified_by" TEXT,
    "verified_at" TIMESTAMPTZ(3),
    "rejection_reason" TEXT,
    "admin_note" TEXT,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "featured_promotions" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "seller_id" TEXT NOT NULL,
    "seller_user_id" TEXT NOT NULL,
    "university_slug" TEXT NOT NULL,
    "package_id" TEXT NOT NULL,
    "package_name" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "duration_hours" INTEGER NOT NULL,
    "product_ids" TEXT[],
    "status" TEXT NOT NULL,
    "payment_submission_id" TEXT,
    "starts_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "approved_by" TEXT,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "featured_promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_config" (
    "id" TEXT NOT NULL,
    "bkash_number" TEXT NOT NULL,
    "nagad_number" TEXT NOT NULL,
    "bkash_enabled" BOOLEAN NOT NULL,
    "nagad_enabled" BOOLEAN NOT NULL,
    "updated_by" TEXT,
    "updated_at" TIMESTAMPTZ(3),

    CONSTRAINT "payment_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_audit_log" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "store_id" TEXT,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT,
    "action" TEXT NOT NULL,
    "previous_status" TEXT,
    "new_status" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_runs" (
    "id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "billing_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_log" (
    "id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_rate_limits" (
    "id" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "api_rate_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_config" (
    "id" TEXT NOT NULL,
    "terms" TEXT[],
    "contact" JSONB,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" TEXT NOT NULL,

    CONSTRAINT "site_config_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE INDEX "user_role_idx" ON "user"("role");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "account_providerId_accountId_idx" ON "account"("providerId", "accountId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "rateLimit_key_key" ON "rateLimit"("key");

-- CreateIndex
CREATE UNIQUE INDEX "staff_roles_active_key_key" ON "staff_roles"("active_key");

-- CreateIndex
CREATE INDEX "staff_roles_status_role_assigned_at_idx" ON "staff_roles"("status", "role", "assigned_at" DESC);

-- CreateIndex
CREATE INDEX "staff_roles_user_id_assigned_at_idx" ON "staff_roles"("user_id", "assigned_at" DESC);

-- CreateIndex
CREATE INDEX "session_roles_expires_at_idx" ON "session_roles"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_user_id_key" ON "sellers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "stores_seller_id_key" ON "stores"("seller_id");

-- CreateIndex
CREATE INDEX "stores_status_university_slug_idx" ON "stores"("status", "university_slug");

-- CreateIndex
CREATE INDEX "stores_user_id_idx" ON "stores"("user_id");

-- CreateIndex
CREATE INDEX "store_follows_store_id_idx" ON "store_follows"("store_id");

-- CreateIndex
CREATE INDEX "store_follows_user_id_created_at_idx" ON "store_follows"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "store_follows_user_id_store_id_key" ON "store_follows"("user_id", "store_id");

-- CreateIndex
CREATE INDEX "products_store_id_created_at_idx" ON "products"("store_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "products_is_active_created_at_idx" ON "products"("is_active", "created_at" DESC);

-- CreateIndex
CREATE INDEX "products_university_slug_is_active_idx" ON "products"("university_slug", "is_active");

-- CreateIndex
CREATE INDEX "products_user_id_idx" ON "products"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_payment_trx_key_key" ON "orders"("payment_trx_key");

-- CreateIndex
CREATE INDEX "orders_buyer_id_created_at_idx" ON "orders"("buyer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "orders_seller_user_id_created_at_idx" ON "orders"("seller_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "orders_store_id_status_delivered_at_idx" ON "orders"("store_id", "status", "delivered_at");

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "orders"("status");

-- CreateIndex
CREATE INDEX "order_items_product_id_idx" ON "order_items"("product_id");

-- CreateIndex
CREATE INDEX "reviews_product_id_created_at_idx" ON "reviews"("product_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "reviews_order_id_product_id_key" ON "reviews"("order_id", "product_id");

-- CreateIndex
CREATE INDEX "email_outbox_status_created_at_idx" ON "email_outbox"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "email_outbox_kind_order_id_key" ON "email_outbox"("kind", "order_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_audience_created_at_idx" ON "notifications"("user_id", "audience", "created_at" DESC);

-- CreateIndex
CREATE INDEX "conversations_seller_user_id_last_message_at_idx" ON "conversations"("seller_user_id", "last_message_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "conversations_buyer_id_product_id_key" ON "conversations"("buyer_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_auto_reply_key_key" ON "messages"("auto_reply_key");

-- CreateIndex
CREATE INDEX "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "preowned_listings_university_slug_moderation_status_created_idx" ON "preowned_listings"("university_slug", "moderation", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "preowned_listings_owner_id_created_at_idx" ON "preowned_listings"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "blood_requests_university_slug_moderation_status_created_at_idx" ON "blood_requests"("university_slug", "moderation", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "blood_requests_owner_id_created_at_idx" ON "blood_requests"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "donor_profiles_owner_id_key" ON "donor_profiles"("owner_id");

-- CreateIndex
CREATE INDEX "donor_profiles_university_slug_moderation_availability_bloo_idx" ON "donor_profiles"("university_slug", "moderation", "availability", "blood_group");

-- CreateIndex
CREATE INDEX "bashalagbe_listings_university_slug_moderation_status_creat_idx" ON "bashalagbe_listings"("university_slug", "moderation", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "bashalagbe_listings_owner_id_created_at_idx" ON "bashalagbe_listings"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "reports_status_created_at_idx" ON "reports"("status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "reports_reporter_id_target_type_target_id_key" ON "reports"("reporter_id", "target_type", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "complaints_open_key_key" ON "complaints"("open_key");

-- CreateIndex
CREATE INDEX "complaints_reporter_id_created_at_idx" ON "complaints"("reporter_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "complaints_status_created_at_idx" ON "complaints"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "complaints_target_type_target_id_status_idx" ON "complaints"("target_type", "target_id", "status");

-- CreateIndex
CREATE INDEX "marketplace_events_university_slug_is_active_updated_at_idx" ON "marketplace_events"("university_slug", "is_active", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "platform_invoices_status_due_at_idx" ON "platform_invoices"("status", "due_at");

-- CreateIndex
CREATE INDEX "platform_invoices_billing_month_status_idx" ON "platform_invoices"("billing_month", "status");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invoices_store_id_billing_month_key" ON "platform_invoices"("store_id", "billing_month");

-- CreateIndex
CREATE UNIQUE INDEX "payment_submissions_open_key_key" ON "payment_submissions"("open_key");

-- CreateIndex
CREATE UNIQUE INDEX "payment_submissions_trx_key_key" ON "payment_submissions"("trx_key");

-- CreateIndex
CREATE INDEX "payment_submissions_status_submitted_at_idx" ON "payment_submissions"("status", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "payment_submissions_store_id_submitted_at_idx" ON "payment_submissions"("store_id", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "featured_promotions_store_id_created_at_idx" ON "featured_promotions"("store_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "featured_promotions_university_slug_status_expires_at_idx" ON "featured_promotions"("university_slug", "status", "expires_at");

-- CreateIndex
CREATE INDEX "featured_promotions_status_expires_at_idx" ON "featured_promotions"("status", "expires_at");

-- CreateIndex
CREATE INDEX "payment_audit_log_store_id_created_at_idx" ON "payment_audit_log"("store_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_audit_log_created_at_idx" ON "payment_audit_log"("created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_audit_log_created_at_idx" ON "admin_audit_log"("created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_audit_log_target_type_target_id_created_at_idx" ON "admin_audit_log"("target_type", "target_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "api_rate_limits_expires_at_idx" ON "api_rate_limits"("expires_at");

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_university_slug_fkey" FOREIGN KEY ("university_slug") REFERENCES "universities"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_identities" ADD CONSTRAINT "seller_identities_id_fkey" FOREIGN KEY ("id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stores" ADD CONSTRAINT "stores_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stores" ADD CONSTRAINT "stores_university_slug_fkey" FOREIGN KEY ("university_slug") REFERENCES "universities"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_follows" ADD CONSTRAINT "store_follows_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_university_slug_fkey" FOREIGN KEY ("university_slug") REFERENCES "universities"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_university_slug_fkey" FOREIGN KEY ("university_slug") REFERENCES "universities"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_outbox" ADD CONSTRAINT "email_outbox_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_invoices" ADD CONSTRAINT "platform_invoices_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "featured_promotions" ADD CONSTRAINT "featured_promotions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---- Added by hand -------------------------------------------------------------------
-- Payment verification queue: orders by payment status (was the "payment.status" index).
CREATE INDEX "orders_payment_status_created_at_idx" ON "orders" (("payment"->>'status'), "created_at" DESC);

-- Business rules the API already enforces, repeated as a second line of defence.
ALTER TABLE "products" ADD CONSTRAINT "products_price_check" CHECK ("price" >= 0);
ALTER TABLE "products" ADD CONSTRAINT "products_original_price_check" CHECK ("original_price" IS NULL OR "original_price" > "price");
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_stock_check" CHECK ("stock" >= 0);
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_price_check" CHECK ("price" IS NULL OR "price" >= 0);
ALTER TABLE "orders" ADD CONSTRAINT "orders_amounts_check" CHECK ("subtotal" >= 0 AND "shipping_fee" >= 0 AND "total" >= 0);
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_quantity_check" CHECK ("quantity" > 0 AND "unit_price" >= 0 AND "line_total" >= 0);
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "preowned_listings" ADD CONSTRAINT "preowned_listings_price_check" CHECK ("price" >= 0);
ALTER TABLE "bashalagbe_listings" ADD CONSTRAINT "bashalagbe_listings_rent_check" CHECK ("rent" >= 0);
ALTER TABLE "blood_requests" ADD CONSTRAINT "blood_requests_donors_needed_check" CHECK ("donors_needed" >= 1);

-- Reference rows for the universities in shared/universities.ts (the app also upserts
-- them at start-up, so a campus added in code needs no manual SQL).
INSERT INTO "universities" ("slug", "name", "short_name") VALUES
  ('diu', 'Daffodil International University', 'DIU'),
  ('nsu', 'North South University', 'NSU'),
  ('brac', 'BRAC University', 'BRAC'),
  ('ewu', 'East West University', 'EWU'),
  ('du', 'University of Dhaka', 'DU')
ON CONFLICT ("slug") DO NOTHING;
