import { BadRequestException } from '@nestjs/common';
import type { ArgumentMetadata } from '@nestjs/common';
import { createValidationPipe } from '../src/common/pipes/validation.pipe';
import { LoginDto, ResetPasswordDto } from '../src/modules/auth/dto/auth.dto';
import { DevelopmentMailQueryDto } from '../src/modules/email/dto/development-mail.dto';
import { CreateUserDto } from '../src/modules/users/dto/create-user.dto';
import { ListUsersDto } from '../src/modules/users/dto/list-users.dto';

const pipe = createValidationPipe();
const body = (metatype: new () => object): ArgumentMetadata => ({ type: 'body', metatype });
const query = (metatype: new () => object): ArgumentMetadata => ({ type: 'query', metatype });

describe('Phase 1 DTO validation', () => {
  describe('LoginDto', () => {
    const valid = { email: 'user@example.com', password: 'SecurePass1' };

    it('accepts a well-formed login request', async () => {
      await expect(pipe.transform(valid, body(LoginDto))).resolves.toMatchObject(valid);
    });

    it.each([
      ['bad email', { ...valid, email: 'not-an-email' }],
      ['too-short password', { ...valid, password: 'Short1' }],
      ['no uppercase letter', { ...valid, password: 'securepass1' }],
      ['no lowercase letter', { ...valid, password: 'SECUREPASS1' }],
      ['no digit', { ...valid, password: 'SecurePass' }],
      ['extra field', { ...valid, role: 'super_admin' }],
    ])('rejects a %s', async (_label: string, payload: object) => {
      await expect(pipe.transform(payload, body(LoginDto))).rejects.toThrow(BadRequestException);
    });
  });

  describe('CreateUserDto', () => {
    const valid = {
      email: 'user@example.com',
      password: 'SecurePass1',
      firstName: 'Ada',
      lastName: 'Lovelace',
    };

    it('accepts a valid create request and optional fields', async () => {
      await expect(
        pipe.transform(
          { ...valid, timezone: 'Europe/London', avatarUrl: 'https://example.com/a.png' },
          body(CreateUserDto),
        ),
      ).resolves.toMatchObject(valid);
    });

    it.each([
      ['weak password', { ...valid, password: 'password' }],
      ['extra isActive field', { ...valid, isActive: true }],
      ['missing last name', { email: valid.email, password: valid.password, firstName: 'Ada' }],
      ['invalid email', { ...valid, email: 'user@localhost' }],
    ])('rejects a %s', async (_label: string, payload: object) => {
      await expect(pipe.transform(payload, body(CreateUserDto))).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('ResetPasswordDto', () => {
    it('accepts a UUID v4 token and a strong password', async () => {
      const payload = {
        token: '123e4567-e89b-42d3-a456-426614174000',
        password: 'NewSecurePass1',
        confirmPassword: 'NewSecurePass1',
      };
      await expect(pipe.transform(payload, body(ResetPasswordDto))).resolves.toMatchObject(payload);
    });

    it('rejects a non-v4 token and a weak password', async () => {
      await expect(
        pipe.transform({ token: 'not-a-uuid', password: 'weak' }, body(ResetPasswordDto)),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('ListUsersDto', () => {
    it('coerces numeric query strings and applies defaults', async () => {
      const result = (await pipe.transform(
        { page: '2', pageSize: '10', search: 'ada', isActive: 'true' },
        query(ListUsersDto),
      )) as ListUsersDto;

      expect(result).toMatchObject({ page: 2, pageSize: 10, search: 'ada', isActive: 'true' });

      const defaults = (await pipe.transform({}, query(ListUsersDto))) as ListUsersDto;
      expect(defaults.page).toBe(1);
      expect(defaults.pageSize).toBe(20);
    });

    it.each([
      ['page below one', { page: '0' }],
      ['page above integer range', { page: '1.5' }],
      ['page that is not a number', { page: 'abc' }],
      ['pageSize below one', { pageSize: '0' }],
      ['pageSize above 100', { pageSize: '101' }],
      ['invalid boolean string', { isActive: 'yes' }],
      ['overlong search', { search: 'x'.repeat(256) }],
      ['extra field', { sort: 'createdAt' }],
    ])('rejects %s', async (_label: string, payload: object) => {
      await expect(pipe.transform(payload, query(ListUsersDto))).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('DevelopmentMailQueryDto', () => {
    it('accepts a valid optional email filter', async () => {
      await expect(
        pipe.transform({ email: 'user@example.com' }, query(DevelopmentMailQueryDto)),
      ).resolves.toMatchObject({ email: 'user@example.com' });
    });

    it.each([
      ['invalid email', { email: 'not-an-email' }],
      ['overlong email', { email: `${'a'.repeat(250)}@example.com` }],
      ['extra field', { limit: 10 }],
    ])('rejects %s', async (_label: string, payload: object) => {
      await expect(pipe.transform(payload, query(DevelopmentMailQueryDto))).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
