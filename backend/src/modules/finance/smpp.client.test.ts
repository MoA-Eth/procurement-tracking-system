import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  encodeSmppMessageParts,
  normalizeSmppPhone,
  sendSmsBatchViaSmpp,
  sendSmsViaSmpp,
} from './smpp.client.js';

function createMockSmppServer(options?: {
  bindStatus?: number;
  submitStatus?: number;
  messageIdPrefix?: string;
}) {
  const receivedSubmits: Array<{ sourceAddr: string; destAddr: string; dataCoding: number; esmClass: number; message: Buffer }> = [];
  const server = net.createServer((socket) => {
    let buf = Buffer.alloc(0);
    let submitCount = 0;

    socket.on('data', (chunk) => {
      const chunkBuf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      buf = Buffer.concat([buf, chunkBuf]);
      while (buf.length >= 16) {
        const len = buf.readUInt32BE(0);
        if (buf.length < len) break;
        const pkt = buf.subarray(0, len);
        buf = buf.subarray(len);

        const cmd = pkt.readUInt32BE(4);
        const seq = pkt.readUInt32BE(12);
        const body = pkt.subarray(16);

        if (cmd === 0x00000009) {
          // bind_transceiver
          const status = options?.bindStatus ?? 0;
          const respBody = status === 0 ? Buffer.from('6031\0', 'ascii') : Buffer.alloc(0);
          const hdr = Buffer.alloc(16);
          hdr.writeUInt32BE(16 + respBody.length, 0);
          hdr.writeUInt32BE(0x80000009, 4);
          hdr.writeUInt32BE(status, 8);
          hdr.writeUInt32BE(seq, 12);
          socket.write(Buffer.concat([hdr, respBody]));
        } else if (cmd === 0x00000004) {
          // submit_sm
          let pos = body.indexOf(0x00) + 1; // skip service_type
          pos += 2; // source_addr_ton, source_addr_npi
          const srcEnd = body.indexOf(0x00, pos);
          const sourceAddr = body.subarray(pos, srcEnd).toString('ascii');
          pos = srcEnd + 1 + 2; // dest_addr_ton, dest_addr_npi
          const dstEnd = body.indexOf(0x00, pos);
          const destAddr = body.subarray(pos, dstEnd).toString('ascii');
          pos = dstEnd + 1;
          const esmClass = body[pos]!;
          pos += 3; // esm_class, protocol_id, priority_flag
          pos = body.indexOf(0x00, pos) + 1; // schedule_delivery_time
          pos = body.indexOf(0x00, pos) + 1; // validity_period
          const dataCoding = body[pos + 2]!;
          const smLength = body[pos + 4]!;
          const message = body.subarray(pos + 5, pos + 5 + smLength);
          receivedSubmits.push({ sourceAddr, destAddr, dataCoding, esmClass, message });

          submitCount++;
          const status = options?.submitStatus ?? 0;
          const msgId = `${options?.messageIdPrefix ?? 'MSG-'}${submitCount}\0`;
          const respBody = status === 0 ? Buffer.from(msgId, 'ascii') : Buffer.alloc(0);
          const hdr = Buffer.alloc(16);
          hdr.writeUInt32BE(16 + respBody.length, 0);
          hdr.writeUInt32BE(0x80000004, 4);
          hdr.writeUInt32BE(status, 8);
          hdr.writeUInt32BE(seq, 12);
          socket.write(Buffer.concat([hdr, respBody]));
        } else if (cmd === 0x00000006) {
          // unbind
          const hdr = Buffer.alloc(16);
          hdr.writeUInt32BE(16, 0);
          hdr.writeUInt32BE(0x80000006, 4);
          hdr.writeUInt32BE(0, 8);
          hdr.writeUInt32BE(seq, 12);
          socket.end(hdr);
        }
      }
    });
  });

  return { server, receivedSubmits };
}

describe('SMPP client', () => {
  const servers: net.Server[] = [];

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (srv) =>
          new Promise<void>((resolve) => {
            srv.close(() => resolve());
          }),
      ),
    );
  });

  it('normalizes Ethiopian and international phone numbers for SMPP', () => {
    expect(normalizeSmppPhone('0927847332')).toBe('251927847332');
    expect(normalizeSmppPhone('0712 345 678')).toBe('251712345678');
    expect(normalizeSmppPhone('+251927847332')).toBe('251927847332');
    expect(normalizeSmppPhone('251927847332')).toBe('251927847332');
    expect(normalizeSmppPhone('   ')).toBe('');
  });

  it('splits long ASCII and Unicode messages with UDH headers', () => {
    const shortParts = encodeSmppMessageParts('Hello MoA');
    expect(shortParts).toHaveLength(1);
    expect(shortParts[0]?.esmClass).toBe(0x00);
    expect(shortParts[0]?.dataCoding).toBe(0x00);

    const longAscii = 'A'.repeat(200);
    const asciiParts = encodeSmppMessageParts(longAscii, 7);
    expect(asciiParts).toHaveLength(2);
    expect(asciiParts[0]?.esmClass).toBe(0x40);
    expect(asciiParts[0]?.shortMessage.subarray(0, 6)).toEqual(
      Buffer.from([0x05, 0x00, 0x03, 7, 2, 1]),
    );
    expect(asciiParts[1]?.shortMessage.subarray(0, 6)).toEqual(
      Buffer.from([0x05, 0x00, 0x03, 7, 2, 2]),
    );

    const amharicParts = encodeSmppMessageParts('የከፍተኛ ክፍያ ማሳወቂያ');
    expect(amharicParts).toHaveLength(1);
    expect(amharicParts[0]?.dataCoding).toBe(0x08);
  });

  it('binds, sends multiple SMS messages, and unbinds cleanly', async () => {
    const { server, receivedSubmits } = createMockSmppServer({ messageIdPrefix: 'ET-' });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as net.AddressInfo).port;

    const results = await sendSmsBatchViaSmpp(
      [
        { phone: '0927847332', message: 'Alert 1' },
        { phone: '+251911234567', message: 'Alert 2' },
      ],
      {
        host: '127.0.0.1',
        port,
        systemId: '6031',
        password: 'secret',
      },
    );

    expect(results).toEqual([
      { success: true, response: 'SMPP ESME_ROK (Message ID: ET-1)' },
      { success: true, response: 'SMPP ESME_ROK (Message ID: ET-2)' },
    ]);
    expect(receivedSubmits).toHaveLength(2);
    expect(receivedSubmits[0]?.sourceAddr).toBe('6031');
    expect(receivedSubmits[0]?.destAddr).toBe('251927847332');
    expect(receivedSubmits[1]?.destAddr).toBe('251911234567');
  });

  it('reports bind authentication errors clearly', async () => {
    const { server } = createMockSmppServer({ bindStatus: 0x0000000e }); // ESME_RINVPASWD
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as net.AddressInfo).port;

    const res = await sendSmsViaSmpp('0927847332', 'Hello', {
      host: '127.0.0.1',
      port,
      systemId: '6031',
      password: 'wrong',
    });

    expect(res.success).toBe(false);
    expect(res.response).toContain('ESME_RINVPASWD');
  });
});
