import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import { v7 as uuidv7 } from 'uuid';
import { MEMBER_TYPE, PersonEntity } from '../database/entities/person.entity.js';
import { normalizeUsername } from './username-rule.js';

export const normalizeEmail = (email: string) => email.trim().normalize('NFC').toLowerCase();

export class EmailAlreadyRegisteredError extends Error {}
export class UsernameAlreadyTakenError extends Error {}

const USERNAME_CONSTRAINT = 'UQ_people_username';
const isUniqueViolation = (error: { code?: string }) => error.code === '23505';
const isUsernameConflict = (error: { code?: string; constraint?: string }) =>
  isUniqueViolation(error) && error.constraint === USERNAME_CONSTRAINT;
export class PersonNotFoundError extends Error {}

@Injectable()
export class PeopleService {
  constructor(
    @InjectRepository(PersonEntity) private readonly people: Repository<PersonEntity>,
    private readonly hasher: PasswordHasher,
  ) {}

  findByEmail(email: string) {
    return this.people.findOneBy({ email: normalizeEmail(email), type: MEMBER_TYPE });
  }

  findById(id: string) {
    return this.people.findOneBy({ id });
  }

  /** Os ids de todos os membros, sem os bots: os destinatários do que vai ao workspace inteiro. */
  async memberIds(manager?: EntityManager): Promise<string[]> {
    const people = manager?.getRepository(PersonEntity) ?? this.people;
    return (await people.find({ where: { type: MEMBER_TYPE }, select: { id: true } })).map((row) => row.id);
  }

  async create(input: { email: string; username: string; name: string; password: string }) {
    const email = normalizeEmail(input.email);
    const person = this.people.create({
      id: uuidv7(),
      type: MEMBER_TYPE,
      email,
      username: normalizeUsername(input.username),
      name: input.name.trim(),
      passwordHash: await this.hasher.hash(input.password),
    });
    // O índice único é quem decide a corrida entre dois cadastros do mesmo e-mail ou do mesmo @usuário.
    await this.people.insert(person).catch((error: { code?: string; constraint?: string }) => {
      if (isUsernameConflict(error)) throw new UsernameAlreadyTakenError(person.username);
      if (isUniqueViolation(error)) throw new EmailAlreadyRegisteredError(email);
      throw error;
    });
    return person;
  }

  async setPassword(id: string, password: string) {
    await this.people.update({ id }, { passwordHash: await this.hasher.hash(password), updatedAt: new Date() });
  }

  /** Troca o @usuário da conta; o índice único decide a corrida com outro cadastro ou outra troca. */
  async setUsername(id: string, username: string) {
    const normalized = normalizeUsername(username);
    await this.people
      .update({ id }, { username: normalized, updatedAt: new Date() })
      .catch((error: { code?: string; constraint?: string }) => {
        if (isUsernameConflict(error)) throw new UsernameAlreadyTakenError(normalized);
        throw error;
      });
  }

  async setFlags(id: string, flags: Partial<Pick<PersonEntity, 'isAdmin' | 'hasDataPermission'>>) {
    await this.people.update({ id }, { ...flags, updatedAt: new Date() });
  }
}
