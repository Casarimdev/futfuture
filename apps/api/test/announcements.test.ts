import { Writable } from 'node:stream';
import type { NotificationChannel } from '@futfuture/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { deliverAnnouncement } from '../src/announcements/deliver';
import {
  StoreError,
  type AnnouncementClaim,
  type AnnouncementRecipient,
  type AnnouncementSchool,
  type AnnouncementStore,
  type AnnouncementToSend,
} from '../src/announcements/store';
import { buildApp } from '../src/app';
import { FakeNotificationSender } from '../src/notifications/fakeSender';
import type { JobLogEntry } from '../src/system/jobs/generateMonthlyInvoices';
import { parseJobArgs } from '../src/system/jobs/run';
import { sendAnnouncements } from '../src/system/notifications/sendAnnouncements';
import { fakeAuth, VALID_TOKEN } from './fakeAuth';

const SCHOOL = '99999999-9999-4999-8999-999999999999';
const ANN = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const REQUEST = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const G1 = '11111111-1111-4111-8111-111111111111';
const G2 = '22222222-2222-4222-8222-222222222222';
const C1 = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const C2 = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2';
const auth = { authorization: `Bearer ${VALID_TOKEN}` };

// Dados fictícios que não podem aparecer em log.
const SCHOOL_NAME = 'Escolinha Fictícia FC';
const TITLE = 'Treino de sábado cancelado';
const BODY = 'Por causa da chuva fictícia.\n\nNos vemos na terça.';
const G1_NAME = 'Responsável Fictícia Souza';
const G1_PHONE = '+5512991234567';
const G1_EMAIL = 'responsavel.ficticia@example.test';
const G2_NAME = 'Outro Responsável Lima';
const G2_PHONE = '+5512998765432';
const SECRETS = [
  SCHOOL_NAME,
  TITLE,
  'chuva fictícia',
  G1_NAME,
  'Fictícia',
  G1_PHONE,
  G1_EMAIL,
  G2_NAME,
  G2_PHONE,
  'Sub-11',
];

interface StoredDelivery {
  id: string;
  guardianId: string;
  channel: NotificationChannel;
  classGroupIds: string[];
  status: 'queued' | 'sent' | 'failed';
}

interface StoredAnnouncement extends AnnouncementToSend {
  status: 'scheduled' | 'sent' | 'cancelled';
  sendAt: Date;
  /** Por responsável: turmas escolhidas em que os filhos estão (o que o banco calcula). */
  audience: Map<string, string[]>;
}

/**
 * Loja em memória com as regras do banco: claim_announcement só reserva o agendado que já
 * pode sair (pelo relógio do "banco", `dbNow`), uma vez por responsável e canal, e-mail só com
 * e-mail; finish_announcement_delivery só sai de queued.
 */
class MemoryAnnouncementStore implements AnnouncementStore {
  deliveries: StoredDelivery[] = [];
  announcements = new Map<string, StoredAnnouncement>();
  dbNow = new Date('2026-11-16T15:00:00.000Z');
  seq = 0;

  constructor(
    readonly schools: AnnouncementSchool[],
    readonly guardians: AnnouncementRecipient[],
    readonly classNames = new Map([
      [C1, 'Sub-11'],
      [C2, 'Sub-13'],
    ]),
  ) {}

  add(announcement: Partial<StoredAnnouncement> & { id: string }): StoredAnnouncement {
    const row: StoredAnnouncement = {
      schoolId: SCHOOL,
      title: TITLE,
      body: BODY,
      classGroupIds: [C1, C2],
      status: 'scheduled',
      sendAt: this.dbNow,
      audience: new Map([
        [G1, [C1]],
        [G2, [C1, C2]],
      ]),
      ...announcement,
    };
    this.announcements.set(row.id, row);
    return row;
  }

  async listSchools(ids: readonly string[] | null) {
    return this.schools.filter((s) => ids === null || ids.includes(s.id));
  }

  async load(id: string) {
    const row = this.announcements.get(id);
    return row
      ? {
          id: row.id,
          schoolId: row.schoolId,
          title: row.title,
          body: row.body,
          classGroupIds: row.classGroupIds,
        }
      : null;
  }

  async claim(id: string): Promise<AnnouncementClaim> {
    const row = this.announcements.get(id);
    if (!row) throw new StoreError('announcement_not_found');
    if (row.status !== 'scheduled') return { status: row.status, claimed: [] };
    if (row.sendAt > this.dbNow) throw new StoreError('announcement_not_due');
    const claimed = [];
    for (const [guardianId, classGroupIds] of row.audience) {
      const guardian = this.guardians.find((g) => g.id === guardianId)!;
      for (const channel of ['whatsapp', 'email'] as const) {
        if (channel === 'email' && !guardian.email) continue;
        if (
          this.deliveries.some(
            (d) => d.guardianId === guardianId && d.channel === channel && d.id.startsWith(id),
          )
        )
          continue;
        const delivery: StoredDelivery = {
          id: `${id}/${(this.seq += 1)}`,
          guardianId,
          channel,
          classGroupIds,
          status: 'queued',
        };
        this.deliveries.push(delivery);
        claimed.push({ id: delivery.id, guardianId, channel, classGroupIds });
      }
    }
    row.status = 'sent';
    return { status: 'sent', claimed };
  }

  async recipients(_schoolId: string, ids: readonly string[]) {
    return this.guardians.filter((g) => ids.includes(g.id));
  }

  async classGroupNames(_schoolId: string, ids: readonly string[]) {
    return new Map([...this.classNames].filter(([id]) => ids.includes(id)));
  }

  async finish(id: string, status: 'sent' | 'failed') {
    const delivery = this.deliveries.find((d) => d.id === id);
    if (!delivery || delivery.status !== 'queued') return false;
    delivery.status = status;
    return true;
  }

  async listDue(schoolId: string, now: Date, limit: number) {
    return [...this.announcements.values()]
      .filter((a) => a.schoolId === schoolId && a.status === 'scheduled' && a.sendAt <= now)
      .slice(0, limit)
      .map((a) => a.id);
  }
}

// Escola num fuso fixo UTC−3 (São Paulo).
const school: AnnouncementSchool = { id: SCHOOL, name: SCHOOL_NAME, timezone: 'America/Sao_Paulo' };
const guardians: AnnouncementRecipient[] = [
  { id: G1, name: G1_NAME, phone: G1_PHONE, email: G1_EMAIL },
  { id: G2, name: G2_NAME, phone: G2_PHONE, email: null },
];

function newStore() {
  return new MemoryAnnouncementStore([school], guardians);
}

function expectNoSecrets(lines: readonly string[]) {
  const all = lines.join('\n');
  for (const secret of SECRETS) expect(all).not.toContain(secret);
}

describe('deliverAnnouncement', () => {
  it('uma mensagem por responsável e canal, com as turmas dos filhos de cada um', async () => {
    const store = newStore();
    store.add({ id: ANN });
    const sender = new FakeNotificationSender();
    const logs: JobLogEntry[] = [];
    const result = await deliverAnnouncement(store, sender, {
      announcementId: ANN,
      job: 'test',
      log: (e) => logs.push(e),
    });
    expect(result).toEqual({ status: 'sent', sent: 3, failed: 0 });
    expect(sender.sent.map((m) => `${m.to}/${m.channel}`).sort()).toEqual(
      [`${G1_EMAIL}/email`, `${G1_PHONE}/whatsapp`, `${G2_PHONE}/whatsapp`].sort(),
    );
    const g1 = sender.sent.find((m) => m.to === G1_PHONE)!;
    expect(g1.text).toBe(
      `Oi, Responsável! Aqui é da ${SCHOOL_NAME}. Tem comunicado novo para a turma Sub-11: ${TITLE}. Qualquer dúvida, é só falar.`,
    );
    expect(sender.sent.find((m) => m.to === G2_PHONE)!.text).toContain(
      'para as turmas Sub-11 e Sub-13:',
    );
    const email = sender.sent.find((m) => m.channel === 'email')!;
    expect(email.subject).toBe(`Comunicado da ${SCHOOL_NAME}: ${TITLE}`);
    expect(email.text).toBe(`${g1.text}\n\n${BODY}`);
    expect(store.deliveries.every((d) => d.status === 'sent')).toBe(true);
    expectNoSecrets(logs.map((l) => JSON.stringify(l)));
  });

  it('com link (tarefa 17), o link vai no fim', async () => {
    const store = newStore();
    store.add({ id: ANN });
    const sender = new FakeNotificationSender();
    await deliverAnnouncement(store, sender, {
      announcementId: ANN,
      job: 'test',
      log: () => {},
      linkFor: async ({ guardianId }) => `https://futfuture.example/r/${guardianId}`,
    });
    expect(sender.sent.find((m) => m.to === G2_PHONE)!.text).toMatch(
      new RegExp(`Para ler completo, acesse: https://futfuture.example/r/${G2}$`),
    );
  });

  it('escola toda: "toda a escola"', async () => {
    const store = newStore();
    store.add({ id: ANN, classGroupIds: [], audience: new Map([[G2, []]]) });
    const sender = new FakeNotificationSender();
    await deliverAnnouncement(store, sender, { announcementId: ANN, job: 'test', log: () => {} });
    expect(sender.sent[0]?.text).toContain('Tem comunicado novo para toda a escola:');
  });

  it('a segunda entrega do mesmo comunicado não manda nada', async () => {
    const store = newStore();
    store.add({ id: ANN });
    const sender = new FakeNotificationSender();
    const opts = { announcementId: ANN, job: 'test', log: () => {} };
    await deliverAnnouncement(store, sender, opts);
    expect(await deliverAnnouncement(store, sender, opts)).toEqual({
      status: 'sent',
      sent: 0,
      failed: 0,
    });
    expect(sender.sent).toHaveLength(3);
  });

  it('canal que falha fica failed, os outros seguem, e o log só tem ids e código', async () => {
    const store = newStore();
    store.add({ id: ANN });
    const sender = new FakeNotificationSender({ failChannels: ['email'] });
    const logs: JobLogEntry[] = [];
    const result = await deliverAnnouncement(store, sender, {
      announcementId: ANN,
      job: 'test',
      log: (e) => logs.push(e),
    });
    expect(result).toEqual({ status: 'sent', sent: 2, failed: 1 });
    expect(store.deliveries.find((d) => d.channel === 'email')?.status).toBe('failed');
    expect(logs.some((l) => l.code === 'fake_failure' && l.channel === 'email')).toBe(true);
    expectNoSecrets(logs.map((l) => JSON.stringify(l)));
  });

  it('cancelado: nada sai', async () => {
    const store = newStore();
    store.add({ id: ANN, status: 'cancelled' });
    const sender = new FakeNotificationSender();
    const result = await deliverAnnouncement(store, sender, {
      announcementId: ANN,
      job: 'test',
      log: () => {},
    });
    expect(result).toEqual({ status: 'cancelled', sent: 0, failed: 0 });
    expect(sender.sent).toEqual([]);
  });
});

describe('job send-announcements', () => {
  const at = (iso: string) => new Date(iso);

  it('às 07:59 não manda; às 08:00 manda o agendado; a rodada seguinte não repete', async () => {
    const store = newStore();
    // Criado às 22:00 de domingo (SP): agendado para segunda às 08:00 (11:00Z).
    store.add({ id: ANN, sendAt: at('2026-11-16T11:00:00.000Z') });
    const sender = new FakeNotificationSender();
    const logs: JobLogEntry[] = [];
    const log = (e: JobLogEntry) => logs.push(e);

    store.dbNow = at('2026-11-16T10:59:00.000Z');
    let summary = await sendAnnouncements(store, sender, { now: store.dbNow, log });
    expect(summary.changed).toBe(0);
    expect(logs.some((l) => l.code === 'outside_hours')).toBe(true);
    expect(sender.sent).toEqual([]);

    store.dbNow = at('2026-11-16T11:00:00.000Z');
    summary = await sendAnnouncements(store, sender, { now: store.dbNow, log });
    expect(summary).toMatchObject({ changed: 3, refused: 0, schoolsFailed: 0 });

    store.dbNow = at('2026-11-16T11:05:00.000Z');
    summary = await sendAnnouncements(store, sender, { now: store.dbNow, log });
    expect(summary.changed).toBe(0);
    expect(sender.sent).toHaveLength(3);
    expectNoSecrets(logs.map((l) => JSON.stringify(l)));
  });

  it('job atrasado depois das 21:00 não manda de noite', async () => {
    const store = newStore();
    store.add({ id: ANN, sendAt: at('2026-11-16T11:00:00.000Z') });
    store.dbNow = at('2026-11-17T00:30:00.000Z'); // 21:30 em SP
    const sender = new FakeNotificationSender();
    await sendAnnouncements(store, sender, { now: store.dbNow, log: () => {} });
    expect(sender.sent).toEqual([]);
    expect(store.announcements.get(ANN)?.status).toBe('scheduled');
  });

  it('o cancelado antes das 08:00 não sai', async () => {
    const store = newStore();
    store.add({ id: ANN, sendAt: at('2026-11-16T11:00:00.000Z'), status: 'cancelled' });
    store.dbNow = at('2026-11-16T11:00:00.000Z');
    const sender = new FakeNotificationSender();
    await sendAnnouncements(store, sender, { now: store.dbNow, log: () => {} });
    expect(sender.sent).toEqual([]);
  });

  it('relógio da API adiantado: o banco diz "ainda não" e fica para a próxima', async () => {
    const store = newStore();
    store.add({ id: ANN, sendAt: at('2026-11-16T11:00:00.000Z') });
    store.dbNow = at('2026-11-16T10:59:00.000Z');
    const sender = new FakeNotificationSender();
    const summary = await sendAnnouncements(store, sender, {
      now: at('2026-11-16T11:01:00.000Z'),
      log: () => {},
    });
    expect(summary).toMatchObject({ changed: 0, schoolsFailed: 0 });
    expect(store.announcements.get(ANN)?.status).toBe('scheduled');
  });

  it('o comando aceita send-announcements', () => {
    expect(parseJobArgs(['send-announcements', '--all'])).toEqual({
      job: 'send-announcements',
      schoolIds: null,
    });
  });
});

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------

interface RpcResult {
  data: unknown;
  error: { code?: string; hint?: string; message?: string; details?: string } | null;
}

const apps: ReturnType<typeof buildApp>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

/** Sender que só termina cada envio quando o teste libera (`release`). */
class GatedSender extends FakeNotificationSender {
  started = 0;
  private gate: Promise<void>;
  release!: () => void;

  constructor() {
    super();
    this.gate = new Promise((resolve) => {
      this.release = resolve;
    });
  }

  override async send(message: Parameters<FakeNotificationSender['send']>[0]) {
    this.started += 1;
    await this.gate;
    await super.send(message);
  }
}

function setup(
  results: Record<string, RpcResult>,
  store = newStore(),
  sender: FakeNotificationSender = new FakeNotificationSender(),
  guardianPageUrl?: string,
) {
  const calls: { fn: string; args: unknown }[] = [];
  const client = {
    rpc: async (fn: string, args: unknown) => {
      calls.push({ fn, args });
      if (fn === 'create_announcement' && !results[fn]?.error) {
        const created = results[fn]!.data as { id: string; status: string };
        if (created.status === 'scheduled' && !store.announcements.has(created.id)) {
          // O banco grava no horário com send_at = agora.
          store.add({ id: created.id });
        }
      }
      return results[fn] ?? { data: null, error: { code: 'XX000' } };
    },
  } as unknown as Partial<SupabaseClient>;
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const background: Promise<void>[] = [];
  const app = buildApp({
    auth: fakeAuth(client),
    corsOrigins: ['http://localhost:8081'],
    logger: { level: 'trace', stream },
    notificationSender: sender,
    announcementStore: () => store,
    onAnnouncementBackground: (task) => background.push(task),
    ...(guardianPageUrl ? { guardianPageUrl } : {}),
  });
  apps.push(app);
  return { app, calls, logs, sender, store, background };
}

const body = {
  schoolId: SCHOOL,
  requestId: REQUEST,
  title: `  ${TITLE}  `,
  body: `${BODY.replace(/\n/g, '\r\n')}  `,
  classGroupIds: [C1, C2, C1],
};

function created(status = 'scheduled', duplicate = false): RpcResult {
  return {
    data: { id: ANN, status, send_at: '2026-11-16T15:00:00.000Z', duplicate },
    error: null,
  };
}

describe('POST /announcements', () => {
  it('sem token, 401 e nada é chamado', async () => {
    const { app, calls } = setup({ create_announcement: created() });
    const res = await app.inject({ method: 'POST', url: '/announcements', payload: body });
    expect(res.statusCode).toBe(401);
    expect(calls).toEqual([]);
  });

  it('no horário: grava com o texto limpo, reserva, responde e manda em segundo plano', async () => {
    const { app, calls, sender, logs, store, background } = setup({
      create_announcement: created(),
    });
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: body,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      id: ANN,
      status: 'sent',
      sendAt: '2026-11-16T15:00:00.000Z',
      duplicate: false,
      // G1 (WhatsApp e e-mail) e G2 (WhatsApp): 2 responsáveis, 3 envios.
      recipients: 2,
    });
    expect(calls).toEqual([
      {
        fn: 'create_announcement',
        args: {
          p_school_id: SCHOOL,
          p_request_id: REQUEST,
          p_title: TITLE,
          p_body: BODY,
          p_class_group_ids: [C1, C2],
        },
      },
    ]);
    expect(background).toHaveLength(1);
    await Promise.all(background);
    expect(sender.sent).toHaveLength(3);
    expect(store.deliveries.map((d) => d.status)).toEqual(['sent', 'sent', 'sent']);
    expectNoSecrets(logs);
  });

  it('responde antes de o sender terminar; depois, todos acabam sent', async () => {
    const sender = new GatedSender();
    const { app, store, background } = setup(
      { create_announcement: created() },
      newStore(),
      sender,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: body,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: 'sent', recipients: 2 });
    // A resposta chegou com o primeiro envio ainda preso no sender.
    expect(sender.started).toBe(1);
    expect(sender.sent).toEqual([]);
    expect(store.deliveries.map((d) => d.status)).toEqual(['queued', 'queued', 'queued']);

    sender.release();
    await Promise.all(background);
    expect(sender.sent).toHaveLength(3);
    expect(store.deliveries.every((d) => d.status === 'sent' || d.status === 'failed')).toBe(true);
  });

  it('canal que falha em segundo plano fica failed; os outros, sent', async () => {
    const sender = new FakeNotificationSender({ failChannels: ['email'] });
    const { app, store, background, logs } = setup(
      { create_announcement: created() },
      newStore(),
      sender,
    );
    await app.inject({ method: 'POST', url: '/announcements', headers: auth, payload: body });
    await Promise.all(background);
    expect(store.deliveries.map((d) => `${d.channel}:${d.status}`).sort()).toEqual([
      'email:failed',
      'whatsapp:sent',
      'whatsapp:sent',
    ]);
    expectNoSecrets(logs);
  });

  it('erro no segundo plano não derruba a API: vai para o log com id e código', async () => {
    const store = newStore();
    store.recipients = async () => {
      throw new StoreError('57014');
    };
    const { app, background, logs, sender } = setup({ create_announcement: created() }, store);
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: body,
    });
    expect(res.statusCode).toBe(201);
    await Promise.all(background);
    expect(sender.sent).toEqual([]);
    // Ficaram queued: depois de 15 minutos aparecem como "não recebeu".
    expect(store.deliveries.every((d) => d.status === 'queued')).toBe(true);
    const failure = logs
      .map((l) => JSON.parse(l))
      .find((l) => l.msg === 'announcement_delivery_failed');
    expect(failure).toMatchObject({ announcement_id: ANN, code: '57014' });
    expectNoSecrets(logs);
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
  });

  it('ao desligar, a API espera o envio em segundo plano terminar', async () => {
    const sender = new GatedSender();
    const { app, store } = setup({ create_announcement: created() }, newStore(), sender);
    await app.inject({ method: 'POST', url: '/announcements', headers: auth, payload: body });
    let closed = false;
    const closing = app.close().then(() => {
      closed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(closed).toBe(false);
    sender.release();
    await closing;
    expect(store.deliveries.every((d) => d.status === 'sent')).toBe(true);
  });

  it('fora do horário: o banco diz "ainda não", fica agendado e nada sai', async () => {
    const store = newStore();
    const { app, sender } = setup({ create_announcement: created() }, store);
    store.add({ id: ANN, sendAt: new Date(store.dbNow.getTime() + 3_600_000) });
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: body,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ status: 'scheduled', recipients: 0 });
    expect(sender.sent).toEqual([]);
  });

  it('toque duplo: devolve o mesmo, 200, sem mandar de novo', async () => {
    const store = newStore();
    store.add({ id: ANN, status: 'sent' });
    const { app, sender } = setup({ create_announcement: created('sent', true) }, store);
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: ANN, duplicate: true, status: 'sent', recipients: 0 });
    expect(sender.sent).toEqual([]);
  });

  it.each([
    [{ code: '42501' }, 403, 'forbidden'],
    [{ code: 'P0002', hint: 'class_group_not_found' }, 404, 'class_group_not_found'],
    [{ code: 'P0001', hint: 'class_group_archived' }, 400, 'class_group_archived'],
    [{ code: 'P0001', hint: 'announcement_no_recipients' }, 400, 'announcement_no_recipients'],
    [
      {
        code: '23514',
        message: `new row violates check: ${TITLE}`,
        details: `Failing row contains (${TITLE})`,
      },
      400,
      'announcement_invalid',
    ],
  ])('erro do banco %j → %i', async (error, status, code) => {
    const { app, logs, sender } = setup({ create_announcement: { data: null, error } });
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: body,
    });
    expect(res.statusCode).toBe(status);
    expect(res.json()).toEqual({ error: code });
    expect(sender.sent).toEqual([]);
    expectNoSecrets(logs);
  });

  it('corpo inválido: 400 sem chamar o banco e sem o texto no log', async () => {
    const { app, calls, logs } = setup({ create_announcement: created() });
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: { ...body, title: `${TITLE} ${'x'.repeat(80)}` },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_request' });
    expect(calls).toEqual([]);
    expectNoSecrets(logs);
  });
});

describe('POST /announcements/:id/cancel', () => {
  it('cancela pelo cancel_announcement com o token do usuário', async () => {
    const { app, calls } = setup({
      cancel_announcement: { data: { id: ANN, status: 'cancelled' }, error: null },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/announcements/${ANN}/cancel`,
      headers: auth,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ id: ANN, status: 'cancelled' });
    expect(calls).toEqual([{ fn: 'cancel_announcement', args: { p_id: ANN } }]);
  });

  it.each([
    [{ code: 'P0001', hint: 'announcement_not_scheduled' }, 400, 'announcement_not_scheduled'],
    [{ code: 'P0002', hint: 'announcement_not_found' }, 404, 'announcement_not_found'],
    [{ code: '42501' }, 403, 'forbidden'],
  ])('erro %j → %i', async (error, status, code) => {
    const { app } = setup({ cancel_announcement: { data: null, error } });
    const res = await app.inject({
      method: 'POST',
      url: `/announcements/${ANN}/cancel`,
      headers: auth,
    });
    expect(res.statusCode).toBe(status);
    expect(res.json()).toEqual({ error: code });
  });

  it('id inválido: 400', async () => {
    const { app, calls } = setup({});
    const res = await app.inject({
      method: 'POST',
      url: '/announcements/abc/cancel',
      headers: auth,
    });
    expect(res.statusCode).toBe(400);
    expect(calls).toEqual([]);
  });
});

describe('link da página no aviso (tarefa 17)', () => {
  const PAGE_URL = 'http://localhost:8081/responsavel';
  const LINK_TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123_-9';

  it('cada aviso leva um link criado com o cliente de quem enviou', async () => {
    const { app, calls, sender, background, logs } = setup(
      {
        create_announcement: created(),
        issue_guardian_link: {
          data: [{ token: LINK_TOKEN, expires_at: '2026-12-17T13:00:00Z' }],
          error: null,
        },
      },
      newStore(),
      new FakeNotificationSender(),
      PAGE_URL,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/announcements',
      headers: auth,
      payload: body,
    });
    expect(res.statusCode).toBe(201);
    await Promise.all(background);
    expect(sender.sent).toHaveLength(3);
    for (const message of sender.sent) {
      expect(message.text).toContain(`${PAGE_URL}#${LINK_TOKEN}`);
    }
    // O cliente das rotas é o do usuário (fakeAuth): o link sai com o token de quem enviou.
    expect(calls.filter((call) => call.fn === 'issue_guardian_link')).toHaveLength(3);
    expect(logs.join(' ')).not.toContain(LINK_TOKEN);
  });

  it('falha ao criar o link: o aviso sai sem link e o log leva só o código', async () => {
    const { app, sender, background, logs } = setup(
      {
        create_announcement: created(),
        issue_guardian_link: {
          data: null,
          error: { code: '42501', message: 'detalhe do banco' },
        },
      },
      newStore(),
      new FakeNotificationSender(),
      PAGE_URL,
    );
    await app.inject({ method: 'POST', url: '/announcements', headers: auth, payload: body });
    await Promise.all(background);
    expect(sender.sent).toHaveLength(3);
    for (const message of sender.sent) expect(message.text).not.toContain(PAGE_URL);
    const text = logs.join(' ');
    expect(text).toContain('announcement_link_failed');
    expect(text).not.toContain('detalhe do banco');
  });
});
