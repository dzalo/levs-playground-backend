# Playground Backend

NestJS backend with authentication, user management, and API documentation.

## Tech Stack

- **Framework**: NestJS
- **Database**: PostgreSQL with Prisma ORM
- **Authentication**: JWT (access + refresh tokens) + Google OAuth
- **Email**: Resend
- **Documentation**: Swagger/OpenAPI

## Quick Start

### Option 1: Docker (Recommended)

```bash
cd backend

# Copy environment file
cp .env.docker .env

# Start database and API
docker-compose up -d

# Run migrations and seed admin (first time only)
docker-compose --profile setup run migrate

# View logs
docker-compose logs -f api
```

Services:
- **API**: http://localhost:3001
- **Swagger**: http://localhost:3001/api/docs
- **Database**: localhost:5432

#### Development with Docker (hot reload)

```bash
docker-compose -f docker-compose.dev.yml up -d
```

#### Stop containers

```bash
docker-compose down

# Remove volumes (database data)
docker-compose down -v
```

---

### Option 2: Local Development

#### Prerequisites

- Node.js 18+
- PostgreSQL database
- (Optional) Resend API key for emails

#### 1. Install dependencies

```bash
cd backend
npm install
```

#### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/playground_db
JWT_ACCESS_SECRET=your-secret-key
JWT_REFRESH_SECRET=your-refresh-secret
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
RESEND_API_KEY=your-resend-api-key
```

#### 3. Set up database

```bash
# Generate Prisma client
npx prisma generate

# Run migrations
npx prisma migrate dev

# Seed admin user
npm run seed
```

#### 4. Start the server

```bash
# Development
npm run start:dev

# Production
npm run build
npm run start:prod
```

Server runs on `http://localhost:3001`

## API Documentation

Swagger docs available at: `http://localhost:3001/api/docs`

## API Endpoints

### Auth

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/register` | Register new user |
| POST | `/auth/login` | Login with email/password |
| POST | `/auth/google` | Google OAuth |
| POST | `/auth/refresh` | Refresh tokens |
| POST | `/auth/logout` | Logout |
| POST | `/auth/verify-email` | Verify email |
| POST | `/auth/forgot-password` | Request password reset |
| POST | `/auth/reset-password` | Reset password |
| GET | `/auth/me` | Get current user |

### Users

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/users` | List users (admin) |
| GET | `/users/:id` | Get user |
| PATCH | `/users/:id` | Update user |
| DELETE | `/users/:id` | Soft delete user |
| PATCH | `/users/:id/restore` | Restore user (admin) |

## Scripts

```bash
npm run start:dev      # Development with watch
npm run build          # Build for production
npm run start:prod     # Run production build
npm run test           # Run unit tests
npm run test:e2e       # Run E2E tests
npm run test:cov       # Test coverage
npm run seed           # Seed admin user
npx prisma studio      # Database GUI
```

## Default Admin

After seeding, login with:
- Email: `admin@example.com`
- Password: `admin123`

(Change these in `.env` before seeding for production)

## Security Features

- Rate limiting (5 login attempts/min, 100 API calls/min)
- JWT with refresh token rotation
- Helmet security headers
- CORS protection
- Password hashing with bcrypt
- Soft delete for data recovery

## Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma    # Database schema
│   └── seed.ts          # Admin seeder
├── src/
│   ├── auth/            # Authentication module
│   ├── users/           # Users module
│   ├── email/           # Email service
│   ├── prisma/          # Prisma service
│   ├── common/          # Shared utilities
│   ├── app.module.ts
│   └── main.ts
├── test/                # E2E tests
└── package.json
```
