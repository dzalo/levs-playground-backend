import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User, Role } from './entities/user.entity';

config();

async function seed() {
  const dataSource = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    entities: [User],
    synchronize: false,
  });

  await dataSource.initialize();
  console.log('Database connected');

  const userRepository = dataSource.getRepository(User);

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@example.com';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';

  const existingAdmin = await userRepository.findOne({ where: { email: adminEmail } });

  if (!existingAdmin) {
    const hashedPassword = await bcrypt.hash(adminPassword, 10);
    const admin = userRepository.create({
      email: adminEmail,
      password: hashedPassword,
      name: 'Admin',
      role: Role.ADMIN,
      isVerified: true,
      isPro: true,
    });
    await userRepository.save(admin);
    console.log('Admin user created:', adminEmail);
  } else {
    console.log('Admin user already exists');
  }

  await dataSource.destroy();
  console.log('Seed completed');
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
