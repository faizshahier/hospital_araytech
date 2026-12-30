import { Global, Injectable, Module } from "@nestjs/common";
import { FieldCrypto, loadFieldCryptoKeys } from "@arya-hms/db";
import { env } from "../config/env";

/** Field encryption (national ID, medical notes, diagnosis text) with keys from the environment. */
@Injectable()
export class CryptoService extends FieldCrypto {
  constructor() {
    super(loadFieldCryptoKeys({ FIELD_ENCRYPTION_KEY: env.FIELD_ENCRYPTION_KEY, NATIONAL_ID_HMAC_KEY: env.NATIONAL_ID_HMAC_KEY }));
  }
}

@Global()
@Module({ providers: [CryptoService], exports: [CryptoService] })
export class CryptoModule {}
