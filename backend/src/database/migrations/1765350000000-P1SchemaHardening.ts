import type { MigrationInterface, QueryRunner } from 'typeorm';

export class P1SchemaHardening1765350000000 implements MigrationInterface {
  name = 'P1SchemaHardening1765350000000';

  private async addCheckConstraintIfMissing(
    queryRunner: QueryRunner,
    table: string,
    constraintName: string,
    expression: string,
  ): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint c
          JOIN pg_class t ON t.oid = c.conrelid
          JOIN pg_namespace n ON n.oid = t.relnamespace
          WHERE n.nspname = 'public'
            AND t.relname = '${table}'
            AND c.conname = '${constraintName}'
        ) THEN
          ALTER TABLE "${table}" ADD CONSTRAINT "${constraintName}" CHECK (${expression});
        END IF;
      END $$;
    `);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    // =========================================================================
    // 1. PROJECTS: task_sequence, settings NOT NULL, Partial Unique Index, CHECK
    // =========================================================================
    await queryRunner.query(
      `ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "task_sequence" BIGINT NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(`
      UPDATE "projects" p
      SET "task_sequence" = COALESCE((
        SELECT GREATEST(
          COUNT(*),
          COALESCE(
            MAX(
              CASE
                WHEN t.task_key ~ '-[0-9]+$'
                THEN CAST(substring(t.task_key FROM '-([0-9]+)$') AS BIGINT)
                ELSE 0
              END
            ),
            0
          )
        )
        FROM "tasks" t
        WHERE t.project_id = p.id
      ), 0)
      WHERE p."task_sequence" = 0
    `);
    await queryRunner.query(
      `UPDATE "projects" SET "settings" = '{}'::jsonb WHERE "settings" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ALTER COLUMN "settings" SET DEFAULT '{}'::jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ALTER COLUMN "settings" SET NOT NULL`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_projects_workspace_key_unique"`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_projects_ws_key_active"
      ON "projects" ("workspace_id", "key")
      WHERE "deleted_at" IS NULL
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_projects_owner_id" ON "projects" ("owner_id")`,
    );
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'projects',
      'chk_projects_date_range',
      '"end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date"',
    );

    // =========================================================================
    // 2. SPRINTS: Partial Unique Index (tối đa 1 ACTIVE/project) & CHECK ngày
    // =========================================================================
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_sprints_one_active_per_project"
      ON "sprints" ("project_id")
      WHERE "status" = 'ACTIVE'
    `);
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'sprints',
      'chk_sprints_date_range',
      '"end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date"',
    );

    // =========================================================================
    // 3. TASKS: completed_at, estimated_hours NUMERIC(8,2), Indexes & CHECKs
    // =========================================================================
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMPTZ NULL`,
    );
    await queryRunner.query(`
      UPDATE "tasks" t
      SET "completed_at" = t."updated_at"
      FROM "statuses" s
      WHERE t."status_id" = s."id"
        AND s."category" = 'DONE'
        AND t."completed_at" IS NULL
    `);
    await queryRunner.query(
      `ALTER TABLE "tasks" ALTER COLUMN "estimated_hours" TYPE NUMERIC(8,2)`,
    );
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_tasks_project_status_active"
      ON "tasks" ("project_id", "status_id")
      WHERE "deleted_at" IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_tasks_assignee_active"
      ON "tasks" ("assignee_id")
      WHERE "deleted_at" IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_tasks_due_date_active"
      ON "tasks" ("due_date")
      WHERE "deleted_at" IS NULL AND "assignee_id" IS NOT NULL
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_tasks_parent_task_id" ON "tasks" ("parent_task_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_tasks_module_id" ON "tasks" ("module_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_tasks_type_id" ON "tasks" ("type_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_tasks_reporter_id" ON "tasks" ("reporter_id")`,
    );
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'tasks',
      'chk_tasks_story_points_non_negative',
      '"story_points" IS NULL OR "story_points" >= 0',
    );
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'tasks',
      'chk_tasks_estimated_hours_non_negative',
      '"estimated_hours" IS NULL OR "estimated_hours" >= 0',
    );
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'tasks',
      'chk_tasks_no_self_parent',
      '"parent_task_id" IS NULL OR "parent_task_id" <> "id"',
    );
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'tasks',
      'chk_tasks_no_self_module',
      '"module_id" IS NULL OR "module_id" <> "id"',
    );
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'tasks',
      'chk_tasks_date_range',
      '"due_date" IS NULL OR "start_date" IS NULL OR "due_date" >= "start_date"',
    );

    // =========================================================================
    // 4. USERS & AUTH TOKENS: LOWER(email), password_hash nullable, drop unique otp_hash
    // =========================================================================
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
    );
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_users_email_lower"
      ON "users" (LOWER("email"))
    `);

    // Xóa mọi UNIQUE index/constraint đang gắn trên password_reset_tokens(otp_hash)
    await queryRunner.query(`
      DO $$
      DECLARE
        idx_record RECORD;
        con_record RECORD;
      BEGIN
        FOR con_record IN
          SELECT c.conname
          FROM pg_constraint c
          JOIN pg_class t ON t.oid = c.conrelid
          JOIN pg_namespace n ON n.oid = t.relnamespace
          WHERE n.nspname = 'public'
            AND t.relname = 'password_reset_tokens'
            AND c.contype = 'u'
            AND pg_get_constraintdef(c.oid) ILIKE '%otp_hash%'
        LOOP
          EXECUTE format('ALTER TABLE "password_reset_tokens" DROP CONSTRAINT IF EXISTS %I', con_record.conname);
        END LOOP;

        FOR idx_record IN
          SELECT indexname
          FROM pg_indexes
          WHERE schemaname = 'public'
            AND tablename = 'password_reset_tokens'
            AND indexdef ILIKE 'CREATE UNIQUE INDEX%'
            AND indexdef ILIKE '%(otp_hash)%'
        LOOP
          EXECUTE format('DROP INDEX IF EXISTS %I', idx_record.indexname);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_password_reset_tokens_user_used"
      ON "password_reset_tokens" ("user_id", "is_used")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_password_reset_tokens_expires_at"
      ON "password_reset_tokens" ("expires_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_sessions_expires_at"
      ON "sessions" ("expires_at")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_email_verifications_expires_at"
      ON "email_verifications" ("expires_at")
    `);

    // =========================================================================
    // 5. STATUSES, WORKFLOW_TRANSITIONS, LABELS, CUSTOM_FIELDS
    // =========================================================================
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'statuses',
      'chk_statuses_wip_limit_positive',
      '"wip_limit" IS NULL OR "wip_limit" >= 1',
    );
    await this.addCheckConstraintIfMissing(
      queryRunner,
      'workflow_transitions',
      'chk_workflow_transitions_distinct_status',
      '"from_status_id" <> "to_status_id"',
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_workflow_transitions_from_status" ON "workflow_transitions" ("from_status_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_workflow_transitions_to_status" ON "workflow_transitions" ("to_status_id")`,
    );
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_labels_project_name_lower"
      ON "labels" ("project_id", LOWER("name"))
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_custom_fields_project_name_lower"
      ON "custom_fields" ("project_id", LOWER("name"))
    `);

    // =========================================================================
    // 6. CÁC FK & QUERY INDEX CÒN THIẾU
    // =========================================================================
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_notifications_user_created" ON "notifications" ("user_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_notifications_type_created" ON "notifications" ("type", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_workspaces_owner_id" ON "workspaces" ("owner_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_workspace_members_role_id" ON "workspace_members" ("role_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_project_members_user_id" ON "project_members" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_project_members_role_id" ON "project_members" ("role_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_workflows_project_id" ON "workflows" ("project_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_work_types_workflow_id" ON "work_types" ("workflow_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_custom_fields_project_id" ON "custom_fields" ("project_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_custom_field_values_field_id" ON "custom_field_values" ("custom_field_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_starred_projects_project_id" ON "starred_projects" ("project_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_ai_analyses_user_id" ON "ai_analyses" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_ai_analyses_project_status_created" ON "ai_analyses" ("project_id", "status", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_task_comments_user_id" ON "task_comments" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_task_attachments_user_id" ON "task_attachments" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_role_permissions_permission_id" ON "role_permissions" ("permission_id")`,
    );

    // =========================================================================
    // 7. XÓA 3 INDEX TRÙNG LẶP (workspaces.slug, workspace_members, task_labels)
    // =========================================================================
    await queryRunner.query(`
      DO $$
      DECLARE
        con_record RECORD;
      BEGIN
        FOR con_record IN
          SELECT c.conname
          FROM pg_constraint c
          JOIN pg_class t ON t.oid = c.conrelid
          JOIN pg_namespace n ON n.oid = t.relnamespace
          WHERE n.nspname = 'public'
            AND t.relname = 'workspaces'
            AND c.contype = 'u'
            AND pg_get_constraintdef(c.oid) ILIKE '%(slug)%'
        LOOP
          EXECUTE format('ALTER TABLE "workspaces" DROP CONSTRAINT IF EXISTS %I', con_record.conname);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspace_members_workspace_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_task_labels_task"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Khôi phục 3 index cũ
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_task_labels_task" ON "task_labels" ("task_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_workspace_members_workspace_id" ON "workspace_members" ("workspace_id")`,
    );

    // Xóa các FK & query indexes mới
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_role_permissions_permission_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_task_attachments_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_task_comments_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_ai_analyses_project_status_created"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_ai_analyses_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_starred_projects_project_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_custom_field_values_field_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_custom_fields_project_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_work_types_workflow_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workflows_project_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_project_members_role_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_project_members_user_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspace_members_role_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workspaces_owner_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_notifications_type_created"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_notifications_user_created"`);

    await queryRunner.query(`DROP INDEX IF EXISTS "uq_custom_fields_project_name_lower"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_labels_project_name_lower"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workflow_transitions_to_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_workflow_transitions_from_status"`);
    await queryRunner.query(
      `ALTER TABLE "workflow_transitions" DROP CONSTRAINT IF EXISTS "chk_workflow_transitions_distinct_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "statuses" DROP CONSTRAINT IF EXISTS "chk_statuses_wip_limit_positive"`,
    );

    await queryRunner.query(`DROP INDEX IF EXISTS "idx_email_verifications_expires_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_sessions_expires_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_password_reset_tokens_expires_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_password_reset_tokens_user_used"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_users_email_lower"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "updated_at"`);

    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "chk_tasks_date_range"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "chk_tasks_no_self_module"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "chk_tasks_no_self_parent"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "chk_tasks_estimated_hours_non_negative"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "chk_tasks_story_points_non_negative"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_reporter_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_type_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_module_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_parent_task_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_due_date_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_assignee_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_project_status_active"`);
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN IF EXISTS "completed_at"`);

    await queryRunner.query(
      `ALTER TABLE "sprints" DROP CONSTRAINT IF EXISTS "chk_sprints_date_range"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_sprints_one_active_per_project"`);

    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "chk_projects_date_range"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_projects_owner_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_projects_ws_key_active"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "idx_projects_workspace_key_unique" ON "projects" ("workspace_id", "key")`,
    );
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "task_sequence"`);
  }
}
