import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1735130000000 implements MigrationInterface {
  name = 'InitialSchema1735130000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create enum types
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."users_role_enum" AS ENUM('USER', 'ADMIN');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."verification_tokens_type_enum" AS ENUM('EMAIL_VERIFY', 'PASSWORD_RESET');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    // Create users table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "email" character varying NOT NULL,
        "password" character varying,
        "name" character varying NOT NULL,
        "role" "public"."users_role_enum" NOT NULL DEFAULT 'USER',
        "isPro" boolean NOT NULL DEFAULT false,
        "isVerified" boolean NOT NULL DEFAULT false,
        "googleId" character varying,
        "refreshToken" character varying,
        "deletedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "UQ_users_googleId" UNIQUE ("googleId"),
        CONSTRAINT "PK_users" PRIMARY KEY ("id")
      )
    `);

    // Create verification_tokens table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "verification_tokens" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "token" character varying NOT NULL,
        "type" "public"."verification_tokens_type_enum" NOT NULL,
        "expiresAt" TIMESTAMP NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_verification_tokens_token" UNIQUE ("token"),
        CONSTRAINT "PK_verification_tokens" PRIMARY KEY ("id")
      )
    `);

    // Create indexes
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_users_email" ON "users" ("email")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_users_googleId" ON "users" ("googleId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_users_deletedAt" ON "users" ("deletedAt")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_verification_tokens_token" ON "verification_tokens" ("token")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_verification_tokens_userId" ON "verification_tokens" ("userId")`);

    // Add foreign key constraint
    await queryRunner.query(`
      ALTER TABLE "verification_tokens"
      ADD CONSTRAINT "FK_verification_tokens_user"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);

    // Enable uuid-ossp extension if not exists
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "verification_tokens" DROP CONSTRAINT IF EXISTS "FK_verification_tokens_user"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_verification_tokens_userId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_verification_tokens_token"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_deletedAt"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_googleId"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_email"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "verification_tokens"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."verification_tokens_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."users_role_enum"`);
  }
}
