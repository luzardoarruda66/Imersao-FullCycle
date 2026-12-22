import type { PersonEntity } from '../database/entities/person.entity.js';

/** O que a API devolve de um membro: nunca o registro inteiro (sem o hash da senha). */
export interface Member {
  id: string;
  email: string;
  nome: string;
  administrador: boolean;
  permissao_dados: boolean;
}

/** Só de membro: o bot não tem e-mail nem sessão, e chegar aqui com um é erro de programação. */
export const toMember = (person: PersonEntity): Member => {
  if (person.type !== 'membro' || person.email === null) throw new Error(`A pessoa ${person.id} não é membro.`);
  return {
    id: person.id,
    email: person.email,
    nome: person.name,
    administrador: person.isAdmin,
    permissao_dados: person.hasDataPermission,
  };
};
