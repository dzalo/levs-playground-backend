import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

describe('UsersController (e2e)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let userAccessToken: string;
  let adminAccessToken: string;
  let testUserId: string;
  let adminUserId: string;

  const testUser = {
    email: 'e2e-user@example.com',
    password: 'password123',
    name: 'E2E User',
  };

  const adminUser = {
    email: 'e2e-admin@example.com',
    password: 'admin123',
    name: 'E2E Admin',
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prismaService = moduleFixture.get<PrismaService>(PrismaService);

    // Create test user
    const hashedPassword = await bcrypt.hash(testUser.password, 10);
    const createdUser = await prismaService.user.create({
      data: {
        email: testUser.email,
        password: hashedPassword,
        name: testUser.name,
        isVerified: true,
      },
    });
    testUserId = createdUser.id;

    // Create admin user
    const adminHashedPassword = await bcrypt.hash(adminUser.password, 10);
    const createdAdmin = await prismaService.user.create({
      data: {
        email: adminUser.email,
        password: adminHashedPassword,
        name: adminUser.name,
        role: Role.ADMIN,
        isVerified: true,
      },
    });
    adminUserId = createdAdmin.id;

    // Login and get tokens
    const userLoginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: testUser.email, password: testUser.password });
    userAccessToken = userLoginResponse.body.accessToken;

    const adminLoginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: adminUser.email, password: adminUser.password });
    adminAccessToken = adminLoginResponse.body.accessToken;
  });

  afterAll(async () => {
    // Clean up
    await prismaService.user.deleteMany({
      where: {
        email: { in: [testUser.email, adminUser.email] },
      },
    });
    await app.close();
  });

  describe('/users (GET)', () => {
    it('should return all users for admin', () => {
      return request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .expect(200)
        .expect((res) => {
          expect(Array.isArray(res.body)).toBe(true);
          expect(res.body.length).toBeGreaterThan(0);
        });
    });

    it('should fail for non-admin user', () => {
      return request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${userAccessToken}`)
        .expect(403);
    });

    it('should fail without authentication', () => {
      return request(app.getHttpServer())
        .get('/users')
        .expect(401);
    });
  });

  describe('/users/:id (GET)', () => {
    it('should return user by id', () => {
      return request(app.getHttpServer())
        .get(`/users/${testUserId}`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.id).toBe(testUserId);
          expect(res.body.email).toBe(testUser.email);
          expect(res.body).toHaveProperty('avatar');
        });
    });

    it('should return 404 for non-existent user', () => {
      return request(app.getHttpServer())
        .get('/users/non-existent-id')
        .set('Authorization', `Bearer ${userAccessToken}`)
        .expect(404);
    });
  });

  describe('/users/:id (PATCH)', () => {
    it('should allow user to update their own name', () => {
      return request(app.getHttpServer())
        .patch(`/users/${testUserId}`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .send({ name: 'Updated Name' })
        .expect(200)
        .expect((res) => {
          expect(res.body.name).toBe('Updated Name');
        });
    });

    it('should not allow user to update their role', () => {
      return request(app.getHttpServer())
        .patch(`/users/${testUserId}`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .send({ role: 'ADMIN' })
        .expect(200)
        .expect((res) => {
          expect(res.body.role).toBe('USER');
        });
    });

    it('should allow admin to update user role', () => {
      return request(app.getHttpServer())
        .patch(`/users/${testUserId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ isPro: true })
        .expect(200)
        .expect((res) => {
          expect(res.body.isPro).toBe(true);
        });
    });

    it('should not allow user to update another user', async () => {
      return request(app.getHttpServer())
        .patch(`/users/${adminUserId}`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .send({ name: 'Hacked' })
        .expect(403);
    });
  });

  describe('/users/:id (DELETE)', () => {
    let userToDeleteId: string;
    let userToDeleteToken: string;

    beforeAll(async () => {
      // Create a user specifically for delete test
      const hashedPassword = await bcrypt.hash('password123', 10);
      const userToDelete = await prismaService.user.create({
        data: {
          email: 'delete-test@example.com',
          password: hashedPassword,
          name: 'Delete Test User',
          isVerified: true,
        },
      });
      userToDeleteId = userToDelete.id;

      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'delete-test@example.com', password: 'password123' });
      userToDeleteToken = loginResponse.body.accessToken;
    });

    afterAll(async () => {
      await prismaService.user.deleteMany({
        where: { email: 'delete-test@example.com' },
      });
    });

    it('should allow user to soft delete their own account', () => {
      return request(app.getHttpServer())
        .delete(`/users/${userToDeleteId}`)
        .set('Authorization', `Bearer ${userToDeleteToken}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.message).toBe('User deleted successfully');
        });
    });

    it('should not allow user to delete another user', () => {
      return request(app.getHttpServer())
        .delete(`/users/${adminUserId}`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .expect(403);
    });
  });

  describe('/users/:id/restore (PATCH)', () => {
    let deletedUserId: string;

    beforeAll(async () => {
      // Create and soft-delete a user for restore test
      const hashedPassword = await bcrypt.hash('password123', 10);
      const deletedUser = await prismaService.user.create({
        data: {
          email: 'restore-test@example.com',
          password: hashedPassword,
          name: 'Restore Test User',
          isVerified: true,
          deletedAt: new Date(),
        },
      });
      deletedUserId = deletedUser.id;
    });

    afterAll(async () => {
      await prismaService.user.deleteMany({
        where: { email: 'restore-test@example.com' },
      });
    });

    it('should allow admin to restore deleted user', () => {
      return request(app.getHttpServer())
        .patch(`/users/${deletedUserId}/restore`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.deletedAt).toBeNull();
        });
    });

    it('should not allow non-admin to restore user', () => {
      return request(app.getHttpServer())
        .patch(`/users/${deletedUserId}/restore`)
        .set('Authorization', `Bearer ${userAccessToken}`)
        .expect(403);
    });
  });
});
