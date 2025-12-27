import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { User, Role } from '../database/entities/user.entity';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {}

  private getAvatarUrl(email: string): string {
    const seed = encodeURIComponent(email);
    return `https://api.dicebear.com/7.x/identicon/svg?seed=${seed}`;
  }

  async findAll(includeDeleted = false) {
    const users = await this.userRepository.find({
      where: includeDeleted ? {} : { deletedAt: IsNull() },
      select: ['id', 'email', 'name', 'role', 'isPro', 'isVerified', 'deletedAt', 'createdAt', 'updatedAt'],
      order: { createdAt: 'DESC' },
    });

    return users.map((user) => ({
      ...user,
      avatar: this.getAvatarUrl(user.email),
    }));
  }

  async findOne(id: string) {
    const user = await this.userRepository.findOne({
      where: { id },
      select: ['id', 'email', 'name', 'role', 'isPro', 'isVerified', 'deletedAt', 'createdAt', 'updatedAt'],
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      ...user,
      avatar: this.getAvatarUrl(user.email),
    };
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    currentUserId: string,
    currentUserRole: Role,
  ) {
    const user = await this.userRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Check permissions
    const isOwner = currentUserId === id;
    const isAdmin = currentUserRole === Role.ADMIN;

    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only update your own profile');
    }

    // Non-admins can only update their name
    const updateData: Partial<User> = {};

    if (dto.name !== undefined) {
      updateData.name = dto.name;
    }

    // Only admins can update role and isPro
    if (isAdmin) {
      if (dto.role !== undefined) {
        updateData.role = dto.role;
      }
      if (dto.isPro !== undefined) {
        updateData.isPro = dto.isPro;
      }
    }

    await this.userRepository.update(id, updateData);

    const updatedUser = await this.userRepository.findOne({
      where: { id },
      select: ['id', 'email', 'name', 'role', 'isPro', 'isVerified', 'createdAt', 'updatedAt'],
    });

    return {
      ...updatedUser,
      avatar: this.getAvatarUrl(updatedUser!.email),
    };
  }

  async softDelete(id: string, currentUserId: string, currentUserRole: Role) {
    const user = await this.userRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Check permissions
    const isOwner = currentUserId === id;
    const isAdmin = currentUserRole === Role.ADMIN;

    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only delete your own account');
    }

    // Prevent deleting other admins (only self-delete for admins)
    if (user.role === Role.ADMIN && !isOwner) {
      throw new ForbiddenException('Cannot delete other admin accounts');
    }

    await this.userRepository.update(id, {
      deletedAt: new Date(),
      refreshToken: null, // Invalidate sessions
    });

    return { message: 'User deleted successfully' };
  }

  async restore(id: string) {
    const user = await this.userRepository.findOne({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.deletedAt) {
      throw new ForbiddenException('User is not deleted');
    }

    await this.userRepository.update(id, { deletedAt: null });

    const restoredUser = await this.userRepository.findOne({
      where: { id },
      select: ['id', 'email', 'name', 'role', 'isPro', 'isVerified', 'deletedAt', 'createdAt', 'updatedAt'],
    });

    return {
      ...restoredUser,
      avatar: this.getAvatarUrl(restoredUser!.email),
    };
  }
}
