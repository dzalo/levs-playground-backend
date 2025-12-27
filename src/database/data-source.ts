import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { User, VerificationToken } from './entities';

config();

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [User, VerificationToken],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
  logging: true,
});
