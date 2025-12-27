import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { User } from '../database/entities/user.entity';
import { VerificationToken, TokenType } from '../database/entities/verification-token.entity';
import { EmailService } from '../email/email.service';
import { RegisterDto, LoginDto, GoogleAuthDto } from './dto';

interface TokenPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
}

interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  picture: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(VerificationToken)
    private tokenRepository: Repository<VerificationToken>,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService,
  ) {}

  private async generateTokens(userId: string, email: string) {
    const accessPayload: TokenPayload = { sub: userId, email, type: 'access' };
    const refreshPayload: TokenPayload = { sub: userId, email, type: 'refresh' };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
        expiresIn: '1h',
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn: '30d',
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private async updateRefreshToken(userId: string, refreshToken: string) {
    const hashedRefreshToken = await bcrypt.hash(refreshToken, 10);
    await this.userRepository.update(userId, { refreshToken: hashedRefreshToken });
  }

  private getAvatarUrl(email: string): string {
    const seed = encodeURIComponent(email);
    return `https://api.dicebear.com/7.x/identicon/svg?seed=${seed}`;
  }

  async register(dto: RegisterDto) {
    const existingUser = await this.userRepository.findOne({
      where: { email: dto.email.toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = this.userRepository.create({
      email: dto.email.toLowerCase(),
      password: hashedPassword,
      name: dto.name,
    });
    await this.userRepository.save(user);

    // Create verification token
    const verificationToken = this.tokenRepository.create({
      userId: user.id,
      token: uuidv4(),
      type: TokenType.EMAIL_VERIFY,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
    });
    await this.tokenRepository.save(verificationToken);

    // Send verification email
    await this.emailService.sendVerificationEmail(user.email, user.name, verificationToken.token);

    const tokens = await this.generateTokens(user.id, user.email);
    await this.updateRefreshToken(user.id, tokens.refreshToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isPro: user.isPro,
        isVerified: user.isVerified,
        avatar: this.getAvatarUrl(user.email),
      },
      ...tokens,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.userRepository.findOne({
      where: { email: dto.email.toLowerCase() },
    });

    if (!user || !user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.deletedAt) {
      throw new UnauthorizedException('Account has been deleted');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.updateRefreshToken(user.id, tokens.refreshToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isPro: user.isPro,
        isVerified: user.isVerified,
        avatar: this.getAvatarUrl(user.email),
      },
      ...tokens,
    };
  }

  async googleAuth(dto: GoogleAuthDto) {
    const decoded = this.jwtService.decode(dto.credential) as GoogleUserInfo;

    if (!decoded || !decoded.email) {
      throw new BadRequestException('Invalid Google credential');
    }

    let user = await this.userRepository.findOne({
      where: [
        { googleId: decoded.sub },
        { email: decoded.email.toLowerCase() },
      ],
    });

    if (user?.deletedAt) {
      throw new UnauthorizedException('Account has been deleted');
    }

    if (!user) {
      // Create new user
      user = this.userRepository.create({
        email: decoded.email.toLowerCase(),
        name: decoded.name,
        googleId: decoded.sub,
        isVerified: decoded.email_verified,
      });
      await this.userRepository.save(user);
    } else if (!user.googleId) {
      // Link Google account to existing user
      user.googleId = decoded.sub;
      user.isVerified = true;
      await this.userRepository.save(user);
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.updateRefreshToken(user.id, tokens.refreshToken);

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        isPro: user.isPro,
        isVerified: user.isVerified,
        avatar: this.getAvatarUrl(user.email),
      },
      ...tokens,
    };
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user || !user.refreshToken || user.deletedAt) {
      throw new UnauthorizedException('Access denied');
    }

    const isRefreshTokenValid = await bcrypt.compare(refreshToken, user.refreshToken);
    if (!isRefreshTokenValid) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokens = await this.generateTokens(user.id, user.email);
    await this.updateRefreshToken(user.id, tokens.refreshToken);

    return tokens;
  }

  async logout(userId: string) {
    await this.userRepository.update(userId, { refreshToken: null });
    return { message: 'Logged out successfully' };
  }

  async verifyEmail(token: string) {
    const verificationToken = await this.tokenRepository.findOne({
      where: { token },
      relations: ['user'],
    });

    if (!verificationToken) {
      throw new BadRequestException('Invalid verification token');
    }

    if (verificationToken.type !== TokenType.EMAIL_VERIFY) {
      throw new BadRequestException('Invalid token type');
    }

    if (verificationToken.expiresAt < new Date()) {
      await this.tokenRepository.delete(verificationToken.id);
      throw new BadRequestException('Verification token has expired');
    }

    await this.userRepository.update(verificationToken.userId, { isVerified: true });
    await this.tokenRepository.delete(verificationToken.id);

    return { message: 'Email verified successfully' };
  }

  async forgotPassword(email: string) {
    const user = await this.userRepository.findOne({
      where: { email: email.toLowerCase() },
    });

    // Don't reveal if email exists
    if (!user || user.deletedAt) {
      return { message: 'If your email is registered, you will receive a password reset link' };
    }

    // Delete any existing password reset tokens
    await this.tokenRepository.delete({
      userId: user.id,
      type: TokenType.PASSWORD_RESET,
    });

    // Create new reset token
    const resetToken = this.tokenRepository.create({
      userId: user.id,
      token: uuidv4(),
      type: TokenType.PASSWORD_RESET,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
    });
    await this.tokenRepository.save(resetToken);

    await this.emailService.sendPasswordResetEmail(user.email, user.name, resetToken.token);

    return { message: 'If your email is registered, you will receive a password reset link' };
  }

  async resetPassword(token: string, newPassword: string) {
    const resetToken = await this.tokenRepository.findOne({
      where: { token },
      relations: ['user'],
    });

    if (!resetToken) {
      throw new BadRequestException('Invalid reset token');
    }

    if (resetToken.type !== TokenType.PASSWORD_RESET) {
      throw new BadRequestException('Invalid token type');
    }

    if (resetToken.expiresAt < new Date()) {
      await this.tokenRepository.delete(resetToken.id);
      throw new BadRequestException('Reset token has expired');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await this.userRepository.update(resetToken.userId, {
      password: hashedPassword,
      refreshToken: null, // Invalidate all sessions
    });

    await this.tokenRepository.delete(resetToken.id);

    return { message: 'Password reset successfully' };
  }

  async getMe(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'email', 'name', 'role', 'isPro', 'isVerified', 'createdAt'],
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      ...user,
      avatar: this.getAvatarUrl(user.email),
    };
  }
}
