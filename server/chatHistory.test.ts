import { describe, expect, it } from 'vitest';
import { ChatMessage } from './models/ChatMessage.ts';
import { setupTestApp, signUp } from './test/setup.ts';

const app = setupTestApp();

async function insertMessages(author: string, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await ChatMessage.create({ author, text: `m${i}` });
}

describe('chat history', () => {
  it('pages newest first, older than a message id', async () => {
    const { agent, user } = await signUp(app);
    await insertMessages(user._id, 5);

    const first = await agent.get('/api/chat/messages').query({ limit: 2 });
    expect(first.body.map((m: { message: string }) => m.message)).toEqual(['m4', 'm3']);
    expect(first.body[0]).toMatchObject({ name: 'Ann', userId: user._id });
    expect(first.body[0].created).toMatch(/^\d{4}-/);

    const older = await agent
      .get('/api/chat/messages')
      .query({ limit: 2, before: first.body[1]._id });
    expect(older.body.map((m: { message: string }) => m.message)).toEqual(['m2', 'm1']);
  });

  it('caps the page size', async () => {
    const { agent, user } = await signUp(app);
    await insertMessages(user._id, 55);
    const res = await agent.get('/api/chat/messages').query({ limit: 1000 });
    expect(res.body).toHaveLength(50);
  });

  it('needs a session and a valid cursor', async () => {
    expect((await app.request.get('/api/chat/messages')).status).toBe(401);
    const { agent } = await signUp(app);
    expect((await agent.get('/api/chat/messages').query({ before: 'nope' })).status).toBe(400);
  });

  it("deleting an account deletes that user's messages", async () => {
    const ann = await signUp(app);
    const bob = await signUp(app, { login: 'bob@example.com', name: 'Bob' });
    await insertMessages(ann.user._id, 2);
    await insertMessages(bob.user._id, 1);

    await ann.agent.delete(`/api/users/${ann.user._id}`);

    const left = await bob.agent.get('/api/chat/messages');
    expect(left.body.map((m: { name: string }) => m.name)).toEqual(['Bob']);
  });

  it('expires messages after 30 days through a TTL index', async () => {
    await ChatMessage.syncIndexes();
    const indexes = await ChatMessage.collection.indexes();
    const ttl = indexes.find(index => index.key.created === 1);
    expect(ttl?.expireAfterSeconds).toBe(30 * 24 * 60 * 60);
  });
});
