import { Injectable, type OnModuleInit } from "@nestjs/common";
import argon2 from "argon2";

/** Argon2id hashing (OWASP-recommended parameters are argon2's defaults: m=64MiB, t=3, p=4). */
@Injectable()
export class PasswordService implements OnModuleInit {
  /** Verified against when the email is unknown, so response time does not reveal which emails exist. */
  private dummyHash = "";

  async onModuleInit() {
    this.dummyHash = await this.hash("dummy-password-never-valid-1");
  }

  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(hash: string | null | undefined, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash || this.dummyHash, password);
    } catch {
      return false;
    }
  }
}
