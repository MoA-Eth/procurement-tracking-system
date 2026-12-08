import net from 'node:net';

export interface SmppConfig {
  host: string;
  port: number;
  systemId: string;
  password: string;
  sourceAddr?: string;
  timeoutMs?: number;
}

export interface SmppSendResult {
  success: boolean;
  response: string;
}

export interface SmppMessageItem {
  phone: string;
  message: string;
}

const CMD_GENERIC_NACK = 0x80000000;
const CMD_SUBMIT_SM = 0x00000004;
const CMD_SUBMIT_SM_RESP = 0x80000004;
const CMD_UNBIND = 0x00000006;
const CMD_UNBIND_RESP = 0x80000006;
const CMD_BIND_TRANSCEIVER = 0x00000009;
const CMD_BIND_TRANSCEIVER_RESP = 0x80000009;
const CMD_ENQUIRE_LINK = 0x00000015;
const CMD_ENQUIRE_LINK_RESP = 0x80000015;

const SMPP_STATUS_NAMES: Record<number, string> = {
  0x00000000: 'ESME_ROK',
  0x00000001: 'ESME_RINVMSGLEN',
  0x00000002: 'ESME_RINVCMDLEN',
  0x00000003: 'ESME_RINVCMDID',
  0x00000004: 'ESME_RINVBNDSTS',
  0x00000005: 'ESME_RALYBND',
  0x00000008: 'ESME_RSYSERR',
  0x0000000a: 'ESME_RINVSRCADR',
  0x0000000b: 'ESME_RINVDSTADR',
  0x0000000c: 'ESME_RINVMSGID',
  0x0000000d: 'ESME_RBINDFAIL',
  0x0000000e: 'ESME_RINVPASWD',
  0x0000000f: 'ESME_RINVSYSID',
  0x00000011: 'ESME_RCANCELFAIL',
  0x00000013: 'ESME_RREPLACEFAIL',
  0x00000014: 'ESME_RMSGQFUL',
  0x00000015: 'ESME_RSERTYPUNSUP',
  0x00000058: 'ESME_RTHROTTLED',
};

export function formatSmppStatus(status: number): string {
  const name = SMPP_STATUS_NAMES[status];
  const hex = `0x${status.toString(16).padStart(8, '0')}`;
  return name ? `${name} (${hex})` : `SMPP error ${hex}`;
}

/**
 * Normalize an Ethiopian or international phone number to E.164 digits without leading '+'
 * (e.g. "0927847332" or "+251927847332" -> "251927847332").
 */
export function normalizeSmppPhone(rawPhone: string): string {
  const cleaned = rawPhone.trim().replace(/[\s()-]+/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) {
    return cleaned.slice(1);
  }
  if (cleaned.startsWith('09') || cleaned.startsWith('07')) {
    return `251${cleaned.slice(1)}`;
  }
  return cleaned;
}

function cString(value: string, encoding: BufferEncoding = 'ascii'): Buffer {
  return Buffer.concat([Buffer.from(value, encoding), Buffer.from([0x00])]);
}

function buildPdu(commandId: number, sequenceNumber: number, body: Buffer = Buffer.alloc(0), commandStatus = 0): Buffer {
  const header = Buffer.alloc(16);
  header.writeUInt32BE(16 + body.length, 0);
  header.writeUInt32BE(commandId, 4);
  header.writeUInt32BE(commandStatus, 8);
  header.writeUInt32BE(sequenceNumber, 12);
  return Buffer.concat([header, body]);
}

function isAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

function toUtf16Be(text: string): Buffer {
  const buf = Buffer.from(text, 'utf16le');
  buf.swap16();
  return buf;
}

export interface EncodedSmppPart {
  esmClass: number;
  dataCoding: number;
  shortMessage: Buffer;
}

/**
 * Split long SMS messages into concatenated UDH segments when exceeding single-SMS limits
 * (160 ASCII chars / 70 UTF-16 chars).
 */
export function encodeSmppMessageParts(message: string, refNumber = 1): EncodedSmppPart[] {
  const ascii = isAscii(message);
  if (ascii) {
    if (message.length <= 160) {
      return [
        {
          esmClass: 0x00,
          dataCoding: 0x00,
          shortMessage: Buffer.from(message, 'ascii'),
        },
      ];
    }
    const chunks: string[] = [];
    for (let i = 0; i < message.length; i += 153) {
      chunks.push(message.slice(i, i + 153));
    }
    const refByte = refNumber & 0xff;
    return chunks.map((chunk, idx) => {
      const udh = Buffer.from([0x05, 0x00, 0x03, refByte, chunks.length, idx + 1]);
      return {
        esmClass: 0x40,
        dataCoding: 0x00,
        shortMessage: Buffer.concat([udh, Buffer.from(chunk, 'ascii')]),
      };
    });
  }

  // Unicode (Amharic, etc.) via UCS-2 / UTF-16BE
  const chars = Array.from(message);
  if (chars.length <= 70) {
    return [
      {
        esmClass: 0x00,
        dataCoding: 0x08,
        shortMessage: toUtf16Be(message),
      },
    ];
  }
  const chunks: string[] = [];
  for (let i = 0; i < chars.length; i += 67) {
    chunks.push(chars.slice(i, i + 67).join(''));
  }
  const refByte = refNumber & 0xff;
  return chunks.map((chunk, idx) => {
    const udh = Buffer.from([0x05, 0x00, 0x03, refByte, chunks.length, idx + 1]);
    return {
      esmClass: 0x40,
      dataCoding: 0x08,
      shortMessage: Buffer.concat([udh, toUtf16Be(chunk)]),
    };
  });
}

function buildBindTransceiverBody(systemId: string, password: string): Buffer {
  return Buffer.concat([
    cString(systemId),
    cString(password),
    cString(''), // system_type
    Buffer.from([0x34, 0x00, 0x00]), // interface_version 3.4, addr_ton 0, addr_npi 0
    cString(''), // address_range
  ]);
}

function buildSubmitSmBody(sourceAddr: string, destAddr: string, part: EncodedSmppPart): Buffer {
  return Buffer.concat([
    cString(''), // service_type
    Buffer.from([0x00, 0x00]), // source_addr_ton=0, source_addr_npi=0
    cString(sourceAddr),
    Buffer.from([0x01, 0x01]), // dest_addr_ton=1 (International), dest_addr_npi=1 (ISDN)
    cString(destAddr),
    Buffer.from([part.esmClass, 0x00, 0x00]), // esm_class, protocol_id, priority_flag
    cString(''), // schedule_delivery_time
    cString(''), // validity_period
    Buffer.from([0x00, 0x00, part.dataCoding, 0x00]), // registered_delivery, replace_if_present, data_coding, sm_default_msg_id
    Buffer.from([part.shortMessage.length]),
    part.shortMessage,
  ]);
}

function parseNullTerminatedString(buf: Buffer): string {
  const zero = buf.indexOf(0x00);
  const slice = zero >= 0 ? buf.subarray(0, zero) : buf;
  return slice.toString('ascii').trim();
}

export async function sendSmsBatchViaSmpp(
  items: SmppMessageItem[],
  config: SmppConfig,
): Promise<SmppSendResult[]> {
  if (items.length === 0) return [];

  const host = config.host.trim();
  const port = config.port;
  const systemId = config.systemId.trim();
  const password = config.password;
  const sourceAddr = (config.sourceAddr ?? '').trim() || systemId;
  const timeoutMs = config.timeoutMs ?? 10_000;

  if (!host || !port || !systemId) {
    return items.map(() => ({
      success: false,
      response: 'SMPP host, port, and System ID are required',
    }));
  }

  return await new Promise<SmppSendResult[]>((resolve) => {
    const results: SmppSendResult[] = items.map(() => ({
      success: false,
      response: 'SMPP connection closed before completion',
    }));

    let settled = false;
    let buffer = Buffer.alloc(0);
    let seqCounter = 1;
    let currentItemIdx = 0;
    let currentParts: EncodedSmppPart[] = [];
    let currentPartIdx = 0;
    let currentMsgIds: string[] = [];
    let unbinding = false;

    const pendingRequests = new Map<number, { cmd: number }>();

    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeoutMs);

    const finish = () => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(results);
    };

    const failRemaining = (reason: string) => {
      for (let i = currentItemIdx; i < results.length; i++) {
        if (!results[i]?.success && results[i]?.response === 'SMPP connection closed before completion') {
          results[i] = { success: false, response: reason };
        }
      }
      finish();
    };

    const sendNextPartOrItem = () => {
      while (currentItemIdx < items.length) {
        const item = items[currentItemIdx]!;
        if (currentParts.length === 0) {
          const normalizedPhone = normalizeSmppPhone(item.phone);
          if (!normalizedPhone) {
            results[currentItemIdx] = { success: false, response: 'Invalid recipient phone number' };
            currentItemIdx++;
            continue;
          }
          currentParts = encodeSmppMessageParts(item.message, (currentItemIdx + 1) % 255 || 1);
          currentPartIdx = 0;
          currentMsgIds = [];
        }

        const part = currentParts[currentPartIdx]!;
        const destAddr = normalizeSmppPhone(item.phone);
        const seq = seqCounter++;
        pendingRequests.set(seq, { cmd: CMD_SUBMIT_SM });
        socket.write(buildPdu(CMD_SUBMIT_SM, seq, buildSubmitSmBody(sourceAddr, destAddr, part)));
        return;
      }

      // All items processed -> unbind cleanly
      unbinding = true;
      const seq = seqCounter++;
      pendingRequests.set(seq, { cmd: CMD_UNBIND });
      socket.write(buildPdu(CMD_UNBIND, seq));
    };

    socket.on('connect', () => {
      const seq = seqCounter++;
      pendingRequests.set(seq, { cmd: CMD_BIND_TRANSCEIVER });
      socket.write(buildPdu(CMD_BIND_TRANSCEIVER, seq, buildBindTransceiverBody(systemId, password)));
    });

    socket.on('data', (chunk) => {
      const chunkBuf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      buffer = Buffer.concat([buffer, chunkBuf]);
      while (buffer.length >= 16) {
        const cmdLength = buffer.readUInt32BE(0);
        if (cmdLength < 16 || cmdLength > 65536) {
          failRemaining(`Invalid SMPP PDU length: ${cmdLength}`);
          return;
        }
        if (buffer.length < cmdLength) break;

        const pduBuf = buffer.subarray(0, cmdLength);
        buffer = buffer.subarray(cmdLength);

        const commandId = pduBuf.readUInt32BE(4);
        const commandStatus = pduBuf.readUInt32BE(8);
        const sequenceNumber = pduBuf.readUInt32BE(12);
        const body = pduBuf.subarray(16);

        if (commandId === CMD_ENQUIRE_LINK) {
          socket.write(buildPdu(CMD_ENQUIRE_LINK_RESP, sequenceNumber));
          continue;
        }

        pendingRequests.delete(sequenceNumber);

        if (commandId === CMD_BIND_TRANSCEIVER_RESP) {
          if (commandStatus !== 0) {
            failRemaining(`SMPP bind failed: ${formatSmppStatus(commandStatus)}`);
            return;
          }
          sendNextPartOrItem();
          continue;
        }

        if (commandId === CMD_SUBMIT_SM_RESP) {
          if (commandStatus !== 0) {
            results[currentItemIdx] = {
              success: false,
              response: `SMPP submit failed: ${formatSmppStatus(commandStatus)}`,
            };
            currentItemIdx++;
            currentParts = [];
            currentPartIdx = 0;
            currentMsgIds = [];
            sendNextPartOrItem();
            continue;
          }

          const msgId = parseNullTerminatedString(body);
          if (msgId) currentMsgIds.push(msgId);
          currentPartIdx++;

          if (currentPartIdx >= currentParts.length) {
            results[currentItemIdx] = {
              success: true,
              response: currentMsgIds.length
                ? `SMPP ESME_ROK (Message ID: ${currentMsgIds.join(', ')})`
                : 'SMPP ESME_ROK',
            };
            currentItemIdx++;
            currentParts = [];
            currentPartIdx = 0;
            currentMsgIds = [];
          }
          sendNextPartOrItem();
          continue;
        }

        if (commandId === CMD_UNBIND_RESP) {
          finish();
          return;
        }

        if (commandId === CMD_GENERIC_NACK) {
          failRemaining(`SMPP generic NACK: ${formatSmppStatus(commandStatus)}`);
          return;
        }
      }
    });

    socket.on('timeout', () => {
      failRemaining(`SMPP connection timed out after ${timeoutMs}ms (${host}:${port})`);
    });

    socket.on('error', (err) => {
      failRemaining(`SMPP error (${host}:${port}): ${err.message}`);
    });

    socket.on('close', () => {
      if (unbinding) {
        finish();
      } else {
        failRemaining(`SMPP connection closed unexpectedly (${host}:${port})`);
      }
    });
  });
}

export async function sendSmsViaSmpp(
  phone: string,
  message: string,
  config: SmppConfig,
): Promise<SmppSendResult> {
  const [result] = await sendSmsBatchViaSmpp([{ phone, message }], config);
  return result ?? { success: false, response: 'SMPP dispatch failed' };
}
