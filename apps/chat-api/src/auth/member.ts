import { MEMBER_TYPE, type PersonEntity } from '../database/entities/person.entity.js';

/** O que a API devolve de um membro: nunca o registro inteiro (sem o hash da senha). */
export interface Member {
  id: string;
  email: string;
  nome: string;
  administrador: boolean;
  permissao_dados: boolean;
}

/** O membro, ou `null` quando a pessoa é um bot: o bot não tem e-mail nem sessão. */
export const asMember = (person: PersonEntity): Member | null => {
  if (person.type !== MEMBER_TYPE || person.email === null) return null;
  return {
    id: person.id,
    email: person.email,
    nome: person.name,
    administrador: person.isAdmin,
    permissao_dados: person.hasDataPermission,
  };
};

/** Só de membro: chegar aqui com um bot é erro de programação. */
export const toMember = (person: PersonEntity): Member => {
  const member = asMember(person);
  if (!member) throw new Error(`A pessoa ${person.id} não é membro.`);
  return member;
};
