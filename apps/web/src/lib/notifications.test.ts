import { addNotification, belongsTo, markRead, removeNotification, unreadSuffix, updateNotification, type Notification, type NotificationPage } from "./notifications";

const item = (id: string, minute: number, extra: Partial<Notification> = {}) =>
  ({ id, criada_em: `2026-03-20T12:0${minute}:00.000Z`, mencao: false, direta: false, ...extra }) as Notification;
const page = (...notificacoes: Notification[]): NotificationPage => ({ notificacoes, tem_mais: false });

describe("notificações", () => {
  it("cada aba mostra o que é dela", () => {
    const both = item("1", 1, { mencao: true, direta: true });
    const direct = item("2", 2, { direta: true });
    expect([belongsTo("todas", direct), belongsTo("mencoes", direct), belongsTo("diretas", direct)]).toEqual([true, false, true]);
    expect([belongsTo("mencoes", both), belongsTo("diretas", both)]).toEqual([true, true]);
  });

  it("a nova entra na primeira página, no lugar dela, sem repetir", () => {
    const pages = [page(item("3", 3), item("1", 1)), page(item("0", 0))];
    expect(addNotification(pages, item("4", 4))[0]!.notificacoes.map((n) => n.id)).toEqual(["4", "3", "1"]);
    expect(addNotification(pages, item("2", 2))[0]!.notificacoes.map((n) => n.id)).toEqual(["3", "2", "1"]);
    expect(addNotification(pages, item("0", 0))).toBe(pages);
    expect(addNotification([], item("0", 0))).toEqual([]);
  });

  it("marca as lidas por id ou até uma posição, e nada mais", () => {
    const pages = [page(item("3", 3), item("2", 2)), page(item("1", 1))];
    const read = (result: NotificationPage[]) => result.flatMap((p) => p.notificacoes.filter((n) => n.lida).map((n) => n.id));
    expect(read(markRead(pages, { ids: ["1"] }))).toEqual(["1"]);
    expect(read(markRead(pages, { ate: { id: "2", criada_em: item("2", 2).criada_em } }))).toEqual(["2", "1"]);
    expect(markRead(pages, { ids: ["9"] })).toBe(pages);
  });

  it("remove, e aplica a que mudou conforme a aba", () => {
    const direct = (id: string, minute: number, extra: Partial<Notification> = {}) => item(id, minute, { direta: true, ...extra });
    const pages = [page(direct("3", 3), direct("1", 1))];
    const ids = (result: NotificationPage[]) => result.flatMap((p) => p.notificacoes.map((n) => n.id));
    expect(ids(removeNotification(pages, "3"))).toEqual(["1"]);
    expect(removeNotification(pages, "9")).toBe(pages);
    expect(updateNotification(pages, "diretas", direct("1", 1, { trecho: "novo" }))[0]!.notificacoes[1]!.trecho).toBe("novo");
    expect(ids(updateNotification(pages, "mencoes", direct("1", 1)))).toEqual(["3", "1"].filter((id) => id !== "1"));
    expect(ids(updateNotification(pages, "diretas", direct("2", 2)))).toEqual(["3", "2", "1"]);
    // Mais antiga que o carregado, com mais por vir: fica para a paginação.
    const partial = [{ ...pages[0]!, tem_mais: true }];
    expect(updateNotification(partial, "diretas", direct("0", 0))).toBe(partial);
  });

  it("diz as não lidas por extenso, com o teto e sem nada em zero", () => {
    expect(unreadSuffix(0)).toBe("");
    expect(unreadSuffix(1)).toBe(", 1 notificação não lida");
    expect(unreadSuffix(120)).toBe(", 99+ notificações não lidas");
  });
});
