import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Injectable, InternalServerErrorException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SecretEncryptionService {
  constructor(private readonly config: ConfigService) {}

  encrypt(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return `v1.${iv.toString('hex')}.${cipher.getAuthTag().toString('hex')}.${encrypted.toString('hex')}`;
  }

  decrypt(value: string) {
    const [version, ivHex, tagHex, encryptedHex] = value.split('.');
    if (version !== 'v1' || !ivHex || !tagHex || !encryptedHex) throw new InternalServerErrorException('Saved secret cannot be decrypted. Check MODEL_SETTINGS_ENCRYPTION_KEY.');
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key(), Buffer.from(ivHex, 'hex'));
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      return Buffer.concat([decipher.update(Buffer.from(encryptedHex, 'hex')), decipher.final()]).toString('utf8');
    } catch {
      throw new InternalServerErrorException('Saved secret cannot be decrypted. Check MODEL_SETTINGS_ENCRYPTION_KEY.');
    }
  }

  private key() {
    const secret = this.config.get<string>('MODEL_SETTINGS_ENCRYPTION_KEY');
    if (!secret || secret.length < 32) throw new ServiceUnavailableException('Set MODEL_SETTINGS_ENCRYPTION_KEY to a secret of at least 32 characters.');
    return createHash('sha256').update(secret).digest();
  }
}
